//! The connections of the store: at most five, first come, first served, and none is waited for without a limit.
//! They aren't those of sqlx's pool. That one waits without a limit when it takes a connection back, so one that died
//! at that moment was never free again.

use sqlx::{ConnectOptions, Connection, MySqlConnection, mysql::MySqlConnectOptions};
use std::{
    future::Future,
    io::ErrorKind::{ConnectionRefused, TimedOut},
    ops::{Deref, DerefMut},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Duration,
};
use tokio::{
    sync::{OwnedSemaphorePermit, Semaphore},
    time::{Instant, error::Elapsed, sleep, timeout, timeout_at},
};
use tracing::{Instrument, Span, field::Empty};

/// So many statements run at once.
const MOST: usize = 5;

/// So long a statement may take once it has its connection. By itself the longest took half a second, with 200 large plans,
/// a backup and a slow Dolt, but once Dolt stood still for 4.9 s, with everything that ran. An old version takes longer the
/// more was saved since, 3.4 s after 7700 saves, and nobody asks for one yet (#121).
pub const ANSWER: Duration = Duration::from_secs(7);

/// So long whoever asks for the health waits for Dolt, in all: longer than for statements that hang, and less than the page
/// waits for it (`quick` in app/page/src/blueprint.ts).
pub const HEALTH: Duration = Duration::from_secs(8);

/// So long an ask waits for a connection. It gets one after statements that hang.
const FREE: Duration = Duration::from_secs(9);

/// So long nothing may listen at the address of Dolt: it may be starting.
const STARTS: Duration = Duration::from_secs(5);

/// So long a connection may take to show that it still works, before it is lent again.
pub const ALIVE: Duration = Duration::from_secs(1);

#[derive(Clone)]
pub struct Connections {
    address: Arc<str>,
    places: Arc<Semaphore>,
    idle: Arc<Mutex<Vec<MySqlConnection>>>,
}

/// A connection for one ask. Only `back` keeps it for the next one. Dropped anywhere else it is closed, and nobody waits
/// for that: in the middle of a statement, after an error, or when whoever asked is gone. Its place is free either way.
pub struct Lent {
    on: MySqlConnection,
    of: Connections,
    _place: OwnedSemaphorePermit,
}

impl Lent {
    /// Only after everything on it was answered.
    pub fn back(self) {
        self.of.idle().push(self.on);
    }

    /// For whoever closes it. It counts no more.
    pub fn alone(self) -> MySqlConnection {
        self.on
    }
}

impl Deref for Lent {
    type Target = MySqlConnection;
    fn deref(&self) -> &MySqlConnection {
        &self.on
    }
}

impl DerefMut for Lent {
    fn deref_mut(&mut self) -> &mut MySqlConnection {
        &mut self.on
    }
}

impl Connections {
    pub fn new(address: &str) -> Self {
        Self {
            address: address.into(),
            places: Arc::new(Semaphore::new(MOST)),
            idle: Arc::default(),
        }
    }

    /// One that works: the last that came back, or a new one.
    pub async fn lend(&self) -> Result<Lent, sqlx::Error> {
        let began = Instant::now();
        let until = began + FREE;
        let place = async {
            let place = timeout_at(until, self.places.clone().acquire_owned()).await;
            // Nobody closes the places.
            place.map_err(late)?.map_err(|_| sqlx::Error::PoolClosed)
        };
        let place = step("waiting for a connection", "", place).await?;
        let lent = |on| Lent {
            on,
            of: self.clone(),
            _place: place,
        };
        let works = async {
            let last = self.idle().pop();
            if let Some(mut on) = last {
                if within(ALIVE, on.ping()).await.is_ok() {
                    return Ok(on);
                }
                // What took this one has mostly taken the others too, and a new one costs little.
                self.idle().clear();
            }
            let new = async {
                loop {
                    match self.new_one().await {
                        Err(sqlx::Error::Io(e))
                            if e.kind() == ConnectionRefused && began.elapsed() < STARTS =>
                        {
                            sleep(Duration::from_millis(100)).await;
                        }
                        new => return new,
                    }
                }
            };
            timeout_at(until, new).await.map_err(late)?
        };
        step("connecting", "", works).await.map(lent)
    }

    async fn new_one(&self) -> Result<MySqlConnection, sqlx::Error> {
        let how: MySqlConnectOptions = self.address.parse()?;
        // It would tell of a slow statement only after its end. Whoever hears of the steps tells of it while it hangs.
        how.disable_statement_logging().connect().await
    }

    fn idle(&self) -> MutexGuard<'_, Vec<MySqlConnection>> {
        self.idle.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn late(_: Elapsed) -> sqlx::Error {
    std::io::Error::new(TimedOut, "Dolt gave no answer").into()
}

/// All that waits for Dolt goes through here, so that whoever hears `tracing` knows what it is at each moment: the kind of
/// step, and the file of the statement under sql/. Never a value. `answered` stays empty when none came, in time or at all.
pub async fn step<T>(
    step: &'static str,
    query: &'static str,
    does: impl Future<Output = Result<T, sqlx::Error>>,
) -> Result<T, sqlx::Error> {
    let span = tracing::info_span!("store", step, query, answered = Empty);
    let does = async {
        let done = does.await;
        // Also a refusal by Dolt, no row, and one that can't be read. Not a connection that broke, or that nobody took.
        use sqlx::Error::{ColumnDecode, Database, RowNotFound};
        if let Ok(_) | Err(Database(_) | RowNotFound | ColumnDecode { .. }) = &done {
            Span::current().record("answered", true);
        }
        done
    };
    does.instrument(span).await
}

/// Every statement of an ask goes through here, so that none keeps its connection for ever.
pub async fn within<T>(
    limit: Duration,
    answer: impl Future<Output = Result<T, sqlx::Error>>,
) -> Result<T, sqlx::Error> {
    timeout(limit, answer).await.map_err(late)?
}

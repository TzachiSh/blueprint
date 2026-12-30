//! The connections of the store: at most five, first come, first served, and none is waited for without a limit.
//! They aren't those of sqlx's pool. That one waits without a limit when it takes a connection back, so one that died
//! at that moment was never free again.

use sqlx::{Connection, MySqlConnection, mysql::MySqlConnectOptions};
use std::{
    future::Future,
    io::ErrorKind::{ConnectionRefused, TimedOut},
    ops::{Deref, DerefMut},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Duration,
};
use tokio::{
    net::TcpStream,
    sync::{OwnedSemaphorePermit, Semaphore},
    time::{Instant, error::Elapsed, sleep, timeout, timeout_at},
};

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

/// So long it looks whether anything listens at the address of Dolt, after an ask has failed. On this computer that is known
/// at once, and whoever asked has waited long enough. When it isn't known by then, Dolt counts as busy.
const LISTENS: Duration = Duration::from_millis(300);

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
        let place = timeout_at(until, self.places.clone().acquire_owned()).await;
        // Nobody closes the places.
        let place = place.map_err(late)?.map_err(|_| sqlx::Error::PoolClosed)?;
        let lent = |on| Lent {
            on,
            of: self.clone(),
            _place: place,
        };
        let last = self.idle().pop();
        if let Some(mut on) = last {
            if within(ALIVE, on.ping()).await.is_ok() {
                return Ok(lent(on));
            }
            // What took this one has mostly taken the others too, and a new one costs little.
            self.idle().clear();
        }
        let new = async {
            loop {
                match MySqlConnection::connect(&self.address).await {
                    Err(sqlx::Error::Io(e))
                        if e.kind() == ConnectionRefused && began.elapsed() < STARTS =>
                    {
                        sleep(Duration::from_millis(100)).await;
                    }
                    new => return new,
                }
            }
        };
        timeout_at(until, new).await.map_err(late)?.map(lent)
    }

    /// Whether Dolt isn't running. One that hangs still takes a connection, and one that is stopped refuses it. Both can
    /// end an ask with the same error, so only this tells them apart.
    pub async fn nobody_listens(&self) -> bool {
        let Ok(at) = self.address.parse::<MySqlConnectOptions>() else {
            return false;
        };
        let there = TcpStream::connect((at.get_host(), at.get_port()));
        matches!(timeout(LISTENS, there).await, Ok(Err(e)) if e.kind() == ConnectionRefused)
    }

    fn idle(&self) -> MutexGuard<'_, Vec<MySqlConnection>> {
        self.idle.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn late(_: Elapsed) -> sqlx::Error {
    std::io::Error::new(TimedOut, "Dolt gave no answer").into()
}

/// Every statement of an ask goes through here, so that none keeps its connection for ever.
pub async fn within<T>(
    limit: Duration,
    answer: impl Future<Output = Result<T, sqlx::Error>>,
) -> Result<T, sqlx::Error> {
    timeout(limit, answer).await.map_err(late)?
}

//! The plans of several projects for one ask. One that takes too long, or can't be read, never holds up the others.

use super::{Core, PLANS};
use crate::{
    features::Plans,
    ports::{Events, Refused, Store, Version},
};
use std::{
    collections::{BTreeMap, VecDeque},
    future::pending,
    sync::{Mutex, PoisonError},
    time::Duration,
};
use tokio::time::{Instant, sleep_until, timeout};

/// So long all of them have together, in one read. After that each is read by itself too, and whichever way is first counts.
const TOGETHER: Duration = Duration::from_secs(1);

/// So long one has by itself at first. It is short, because those that hang come before others that don't.
const SHORT: Duration = Duration::from_millis(250);

/// So long those that are left have then, in all, when others are there already.
const LEFT: Duration = Duration::from_secs(2);

/// So long all of it takes at most. The page gives up on an ask after 15 seconds.
const LONGEST: Duration = Duration::from_secs(8);

type Found = Vec<(String, Version)>;

/// What came so far. Each project is read by itself, and two at a time, so that other asks still get to the store.
#[derive(Default)]
struct Came(Mutex<BTreeMap<String, Found>>);

impl Came {
    fn all<T>(&self, run: impl FnOnce(&mut BTreeMap<String, Found>) -> T) -> T {
        run(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }

    async fn round(&self, store: &impl Store, names: &[&str], limit: Duration) {
        let left = |all: &mut BTreeMap<String, Found>| {
            let left = names.iter().copied();
            left.filter(|name| !all.contains_key(*name)).collect()
        };
        let left: Mutex<VecDeque<&str>> = Mutex::new(self.all(left));
        let next = || {
            let mut left = left.lock().unwrap_or_else(PoisonError::into_inner);
            left.pop_front()
        };
        let one = async || {
            while let Some(name) = next() {
                if let Ok(Ok(found)) = timeout(limit, store.list(PLANS, name)).await {
                    self.all(|all| all.insert(name.into(), found));
                }
            }
        };
        tokio::join!(one(), one());
    }
}

impl<S: Store, E: Events> Core<S, E> {
    /// The plans of each of these projects. One that isn't in it wasn't there in time. It is refused only when none was.
    pub(super) async fn each(&self, names: &[&str]) -> Result<BTreeMap<String, Plans>, Refused> {
        let until = Instant::now() + LONGEST;
        let came = Came::default();
        let together = async {
            let Ok(found) = self.store.lists(PLANS, names).await else {
                // Reading each by itself tells which of them it was.
                return pending().await;
            };
            let mut all: BTreeMap<String, Found> = BTreeMap::new();
            all.extend(names.iter().map(|name| (name.to_string(), Vec::new())));
            for (place, version) in found {
                let of_it = all.entry(place.project).or_default();
                of_it.push((place.key, version));
            }
            all
        };
        let apart = async {
            came.round(&self.store, names, SHORT).await;
            let left = came.round(&self.store, names, LONGEST);
            match came.all(|all| all.is_empty()) {
                true => left.await,
                false => drop(timeout(LEFT, left).await),
            }
        };
        tokio::pin!(together);
        let all = match timeout(TOGETHER, &mut together).await {
            Ok(all) => all,
            Err(_) => tokio::select! {
                all = together => all,
                () = apart => came.all(std::mem::take),
                () = sleep_until(until) => came.all(std::mem::take),
            },
        };
        if all.is_empty() && !names.is_empty() {
            return Err(Refused::Busy("no project was read in time".into()));
        }
        let read = all
            .into_iter()
            .map(|(name, found)| (name, self.read(found)));
        Ok(read.collect())
    }
}

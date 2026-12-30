//! The only place that gives a time. No two are the same, so they also give the order.

use blueprint_contract::asks::Press;
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

/// Holds the next free time.
#[derive(Default)]
pub struct Clock(AtomicU64);

impl Clock {
    /// From now on every time is later than this one.
    pub fn after(&self, time: u64) {
        self.0.fetch_max(time + 1, Ordering::SeqCst);
    }

    /// The time now, for what is in no order with others. It isn't before any time that was given.
    pub fn latest(&self) -> u64 {
        let given = self.0.load(Ordering::SeqCst).saturating_sub(1);
        wall().max(given)
    }

    /// In milliseconds since 1970: the clock, or one more than the time before in the same millisecond.
    pub fn now(&self) -> u64 {
        self.0.fetch_max(wall(), Ordering::SeqCst);
        self.0.fetch_add(1, Ordering::SeqCst)
    }
}

fn wall() -> u64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH);
    since.map_or(0, |since| since.as_millis() as u64)
}

/// Who presses or writes. Whatever they do in one ask, each thing gets a time of its own.
pub struct By<'a> {
    pub name: &'a str,
    /// The id of that ask.
    pub ask: &'a str,
    pub clock: &'a Clock,
}

impl By<'_> {
    pub fn press(&self) -> Press {
        Press {
            by: self.name.into(),
            at: self.clock.now(),
        }
    }
}

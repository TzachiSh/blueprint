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

    /// In milliseconds since 1970: the clock, or one more than the time before in the same millisecond.
    pub fn now(&self) -> u64 {
        let clock = SystemTime::now().duration_since(UNIX_EPOCH);
        let clock = clock.map_or(0, |since| since.as_millis() as u64);
        self.0.fetch_max(clock, Ordering::SeqCst);
        self.0.fetch_add(1, Ordering::SeqCst)
    }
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

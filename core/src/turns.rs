//! Whoever changes a record waits for its turn, so that of two asks about one thing the later one counts,
//! however long the store takes for the first. Only in memory: one core has the store for itself.

use crate::ports::Place;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, PoisonError, Weak},
    time::Duration,
};
use tokio::{sync::OwnedMutexGuard, time::timeout};

/// So long an ask waits for those before it. The client hears that nothing was saved before it gives up by itself.
const LONGEST: Duration = Duration::from_secs(15);

type Line = tokio::sync::Mutex<()>;
/// As long as this is there, nobody else changes that record.
pub type Turn = OwnedMutexGuard<()>;

/// The line at each record that somebody changes now.
#[derive(Default)]
pub struct Turns(Mutex<HashMap<Place, Weak<Line>>>);

impl Turns {
    /// It stands in line from the first time that this is polled. Nothing when the ones before it take too long.
    /// Beside the turn: whether it had to wait.
    pub async fn wait(&self, place: Place) -> Option<(Turn, bool)> {
        let line = self.line(place);
        if let Ok(turn) = line.clone().try_lock_owned() {
            return Some((turn, false));
        }
        let turn = timeout(LONGEST, line.lock_owned()).await.ok()?;
        Some((turn, true))
    }

    fn line(&self, place: Place) -> Arc<Line> {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(line) = all.get(&place).and_then(Weak::upgrade) {
            return line;
        }
        // Where nobody stands any more.
        all.retain(|_, line| line.strong_count() > 0);
        let line = Arc::default();
        all.insert(place, Arc::downgrade(&line));
        line
    }
}

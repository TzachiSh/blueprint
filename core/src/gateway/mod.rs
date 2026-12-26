//! The one way in.
//! In: an ask, the key of the connection, the name of the window. Out: an answer with the same id.
//! Check: checks/src/lib.rs

mod run;

use crate::{
    Parts,
    ports::{Events, Store},
};

pub struct Core<S: Store, E: Events> {
    #[expect(dead_code, reason = "the first version uses it")]
    store: S,
    #[expect(dead_code, reason = "the first version uses it")]
    events: E,
    #[expect(dead_code, reason = "the first version uses it")]
    parts: Parts,
}

impl<S: Store, E: Events> Core<S, E> {
    pub fn open(store: S, events: E, parts: Parts) -> Self {
        Self {
            store,
            events,
            parts,
        }
    }
}

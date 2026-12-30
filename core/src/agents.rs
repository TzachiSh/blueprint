//! Which agents are there: when each window asked last, and whether it waits now. Only in memory, so a new start knows none.
//! An agent is heard only when it asks. Whether a silent one works or is gone, nobody can tell from here.

use crate::clock::Clock;
use blueprint_contract::asks::{Agent, AgentHeard, AgentHeardIs, AgentNotHeard, AgentNotHeardIs};
use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
};

/// A project, and a window in it.
type At = (String, String);

pub struct Agents {
    began: u64,
    /// A window stays here until the next start. On one computer these are few.
    heard: Mutex<HashMap<At, Heard>>,
}

#[derive(Default)]
struct Heard {
    at: u64,
    /// So many of its asks wait now.
    waits: usize,
}

/// As long as this is there, the agent waits.
pub struct Waits<'a> {
    agents: &'a Agents,
    clock: &'a Clock,
    at: At,
}

impl Agents {
    pub fn new(began: u64) -> Self {
        Self {
            began,
            heard: Mutex::default(),
        }
    }

    /// It asked something in this project.
    pub fn asks(&self, project: &str, window: &str, clock: &Clock) {
        self.change((project.into(), window.into()), clock, |_| {});
    }

    pub fn waits<'a>(&'a self, project: &str, window: &str, clock: &'a Clock) -> Waits<'a> {
        let at: At = (project.into(), window.into());
        self.change(at.clone(), clock, |heard| heard.waits += 1);
        Waits {
            agents: self,
            clock,
            at,
        }
    }

    pub fn is(&self, project: &str, window: &str) -> Agent {
        let all = self.all();
        let heard = all.get(&(project.into(), window.into()));
        let Some(heard) = heard else {
            return Agent::NotHeard(AgentNotHeard {
                is: AgentNotHeardIs::NotHeard,
                since: self.began,
            });
        };
        let is = match heard.waits {
            0 => AgentHeardIs::Seen,
            _ => AgentHeardIs::Listening,
        };
        Agent::Heard(AgentHeard { is, at: heard.at })
    }

    fn change(&self, at: At, clock: &Clock, change: impl FnOnce(&mut Heard)) {
        let mut all = self.all();
        let heard = all.entry(at).or_default();
        change(heard);
        heard.at = clock.latest();
    }

    fn all(&self) -> MutexGuard<'_, HashMap<At, Heard>> {
        self.heard.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl Drop for Waits<'_> {
    fn drop(&mut self) {
        let at = std::mem::take(&mut self.at);
        self.agents.change(at, self.clock, |heard| heard.waits -= 1);
    }
}

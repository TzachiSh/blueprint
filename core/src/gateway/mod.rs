//! The one way in.
//! In: an ask, the key of the connection, the name of the window. Out: an answer with the same id.
//! Check: checks/tests/way_in.rs

mod run;
mod shape;

use crate::{
    No, Parts,
    entities::{
        access::{OWNER, Table},
        plan::{Form, Plan},
    },
    ports::{Done, Events, Place, Refused, Store},
};
use blueprint_contract::seal;
use serde_json::json;
use std::{
    collections::BTreeSet,
    sync::atomic::{AtomicU64, Ordering},
};
use tokio::sync::watch;

pub struct Core<S: Store, E: Events> {
    store: S,
    events: E,
    parts: Parts,
    shapes: shape::Shapes,
    form: Form,
    /// Wakes whoever waits: something was saved, or, with `true`, Blueprint stops.
    news: watch::Sender<bool>,
    /// The next free time, so that no two asks have the same.
    last: AtomicU64,
}

/// Where a plan stands: one record each.
fn plan_place(project: &str, plan: &str) -> Place {
    Place {
        kind: PLANS,
        project: project.into(),
        key: plan.into(),
    }
}

const PLANS: &str = "plan";

/// Where the table of connections stands: one record for all projects.
fn table_place() -> Place {
    Place {
        kind: "access",
        project: String::new(),
        key: String::new(),
    }
}

impl<S: Store, E: Events> Core<S, E> {
    /// At the first start it makes the owner's key and gives it, this once. The store gets only its hash.
    /// It refuses to start when the table of connections is there and can't be read.
    pub async fn open(store: S, events: E, parts: Parts) -> Result<(Self, Option<String>), String> {
        let core = Self {
            store,
            events,
            parts,
            shapes: shape::Shapes::read()?,
            form: Form::read()?,
            news: watch::Sender::new(false),
            last: AtomicU64::new(0),
        };
        let key = core.owner_key(false).await?;
        let newest = core.newest().await;
        let newest = newest.map_err(|no| format!("{} {}", no.field, no.says))?;
        core.last.store(newest + 1, Ordering::SeqCst);
        Ok((core, key))
    }

    /// The newest time in the store. The old tables name the projects too that nobody has any more.
    async fn newest(&self) -> Result<u64, No> {
        let (n, _) = self.table(None).await?;
        let mut newest = 0;
        let mut projects = BTreeSet::new();
        for at in 1..=n {
            let Some(table) = self.table(Some(at)).await?.1 else {
                continue;
            };
            newest = newest.max(table.newest());
            projects.extend(table.projects(OWNER).into_keys().map(str::to_string));
        }
        for project in projects {
            let plans = self.plans(Some(&project)).await?.all;
            newest = plans.iter().map(Plan::newest).fold(newest, u64::max);
        }
        Ok(newest)
    }

    /// Blueprint stops: whoever waits gets an answer now, and nobody waits any more.
    pub fn stop(&self) {
        self.news.send_replace(true);
    }

    /// For whoever runs Blueprint and lost the owner's key: a new one, and the old one stops.
    pub async fn new_owner_key(&self) -> Result<String, String> {
        match self.owner_key(true).await? {
            Some(key) => Ok(key),
            None => Err("no new key was made".into()),
        }
    }

    /// Not an ask. Of several that start at once on one store, one makes the key.
    async fn owner_key(&self, anew: bool) -> Result<Option<String>, String> {
        let place = table_place();
        loop {
            let version = match self.store.get(&place, None).await {
                Ok(version) => version,
                Err(refused) => return Err(format!("the store doesn't answer: {refused:?}")),
            };
            let table = version
                .as_ref()
                .and_then(|v| Table::read(v.value.as_ref()?));
            if version.is_some() && table.is_none() {
                return Err("the table of connections can't be read: bring the backup back".into());
            }
            if table.is_some() && !anew {
                return Ok(None);
            }
            let key = random(16)?;
            let table = match table {
                Some(mut table) => {
                    table.new_owner(seal(&key));
                    table
                }
                None => Table::new(seal(&key)),
            };
            let id = random(8)?;
            let done = Done {
                who: "core/".into(),
                id: id.clone(),
                mark: id,
                answer: json!({}),
            };
            let n = version.map_or(0, |version| version.n);
            match self
                .store
                .add(done, vec![(place.clone(), n, json!(table))])
                .await
            {
                Ok(()) => return Ok(Some(key)),
                Err(Refused::First | Refused::Known(_)) => {}
                Err(refused) => return Err(format!("the store doesn't answer: {refused:?}")),
            }
        }
    }
}

/// Random bytes, in hex.
fn random(bytes: usize) -> Result<String, String> {
    let mut made = vec![0u8; bytes];
    getrandom::fill(&mut made).map_err(|_| "this computer gives no random numbers".to_string())?;
    Ok(made.iter().map(|byte| format!("{byte:02x}")).collect())
}

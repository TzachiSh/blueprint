//! The one way in.
//! In: an ask, the key of the connection, the name of the window. Out: an answer with the same id.
//! Check: checks/tests/way_in.rs

mod run;
mod secrets;
mod shape;

use crate::{
    Parts,
    agents::Agents,
    clock::Clock,
    entities::{
        access::{OWNER, Table},
        plan::{Form, Plan, line, made_by},
    },
    ports::{After, Done, Events, Place, Refused, Store},
};
use blueprint_contract::{errors, errors::Reader, seal};
use serde_json::{Value, json};
use tokio::{
    sync::watch,
    time::{Duration, sleep},
};

pub use shape::LARGEST_MB;

pub struct Core<S: Store, E: Events> {
    store: S,
    events: E,
    parts: Parts,
    shapes: shape::Shapes,
    form: Form,
    /// By which code the lines of the list are made.
    made_by: String,
    /// Wakes whoever waits: something was saved, or, with `true`, Blueprint stops.
    news: watch::Sender<bool>,
    clock: Clock,
    /// The hashes of the keys that whoever runs Blueprint made for the page and the CLI.
    made: Vec<String>,
    /// And that of the page's key by itself: only there the owner reads the answer.
    page: String,
    secrets: secrets::Secrets,
    agents: Agents,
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

/// So many plans are read at once to make their lines.
const AT_ONCE: usize = 500;

/// So long it leaves a store alone that refused some of them.
const AGAIN: Duration = Duration::from_secs(3);

/// Where the table of connections stands: one record for all projects.
fn table_place() -> Place {
    Place {
        kind: "access",
        project: String::new(),
        key: String::new(),
    }
}

/// The `id` of an answer. It leads to the lines of the log.
pub struct Id {
    pub text: String,
    /// Only then the same ask can come again with it.
    pub is_of_ask: bool,
}

impl Id {
    /// For an answer to an ask whose own `id` can't be read, is too long, or has a secret in it.
    pub fn random() -> Self {
        Self {
            text: random(8).expect("this computer gave random numbers for the keys"),
            is_of_ask: false,
        }
    }
}

impl<S: Store, E: Events> Core<S, E> {
    /// At the first start it makes the owner's key and gives it, this once. The store gets only its hash.
    /// It refuses to start when the table of connections is there and can't be read.
    pub async fn open(store: S, events: E, parts: Parts) -> Result<(Self, Option<String>), String> {
        errors::read()?;
        let clock = Clock::default();
        let core = Self {
            store,
            events,
            parts,
            shapes: shape::Shapes::read()?,
            form: Form::read()?,
            made_by: made_by(),
            news: watch::Sender::new(false),
            agents: Agents::new(clock.latest()),
            clock,
            made: Vec::new(),
            page: String::new(),
            secrets: secrets::Secrets::default(),
        };
        // Before the key: it is given only once, so nothing may fail after it.
        let newest = core.newest().await;
        let newest = newest.map_err(|refused| silent(&refused))?;
        core.clock.after(newest);
        let key = core.owner_key(false).await?;
        Ok((core, key))
    }

    /// The keys that whoever runs Blueprint has. By the page's it knows, also without the store, that the owner reads
    /// the answer there. And only whoever has the right key of the page or the CLI hears that nobody let it in yet.
    pub fn knows(&mut self, page: &str, cli: &str, owner: &str) {
        self.made = vec![seal(page), seal(cli)];
        self.page = seal(page);
        self.hides([page, cli, owner].map(String::from));
    }

    /// What else no refusal and no line of the log may repeat: the code for the page, and the passwords in the settings.
    pub fn hides(&mut self, secrets: impl IntoIterator<Item = String>) {
        self.secrets.add(secrets);
    }

    /// The `id` for the answer to this ask, and for each line of the log.
    pub fn id(&self, key: &str, ask: &Value) -> Id {
        let id = ask.get("id").and_then(Value::as_str).filter(|id| {
            (1..=self.shapes.longest_id).contains(&id.chars().count())
                && !self.secrets.is_in(key, id)
        });
        id.map_or_else(Id::random, |id| Id {
            text: id.into(),
            is_of_ask: true,
        })
    }

    /// How many characters the name of a window may have.
    pub fn longest_window(&self) -> usize {
        self.shapes.longest_window
    }

    /// Who reads the answer to an ask with this key.
    pub fn reader(&self, key: &str) -> Reader {
        match !key.is_empty() && self.page == seal(key) {
            true => Reader::Owner,
            false => Reader::Program,
        }
    }

    /// The newest time in the store. A project that is in no table any more left it by a change of the table,
    /// and that was later than its plans.
    async fn newest(&self) -> Result<u64, Refused> {
        let Some(table) = self.table().await?.1 else {
            return Ok(0);
        };
        let mut newest = table.at;
        for project in table.projects(OWNER).into_keys() {
            let plans = self.plans(Some(project)).await?.all;
            newest = plans.iter().map(|plan| plan.at).fold(newest, u64::max);
        }
        Ok(newest)
    }

    /// The lines that are missing, or that another version of Blueprint made. It goes on beside the asks: until a line is
    /// there, the list makes it from the whole plan. Each portion is saved by itself, so a start that was broken off goes on
    /// where it stood. It goes through the plans once: two versions on one store would never be done with each other.
    pub async fn make_lines(&self) {
        let mut after = None;
        loop {
            match self.next_lines(after.clone()).await {
                Ok(None) => return,
                Ok(last) => after = last,
                Err(refused) => {
                    tracing::warn!(why = silent(&refused), "lines");
                    sleep(AGAIN).await;
                }
            }
        }
    }

    /// Gives the last plan that it made one for, or nothing when none was left.
    async fn next_lines(&self, after: After) -> Result<After, Refused> {
        let old = self.store.unlined(&self.made_by, after, AT_ONCE).await?;
        let last = old.last();
        let last = last.map(|(place, _)| (place.project.clone(), place.key.clone()));
        if last.is_some() {
            let lines = old.into_iter().map(|(place, version)| {
                let plan = version.value.as_ref();
                let plan = plan.and_then(|plan| Plan::read(plan, &self.form));
                (place, version.n, line(plan.as_ref(), &self.made_by))
            });
            self.store.line(lines.collect()).await?;
        }
        Ok(last)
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
                Err(refused) => return Err(silent(&refused)),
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
                .add(done, vec![(place.clone(), n, json!(table)).into()])
                .await
            {
                Ok(()) => return Ok(Some(key)),
                Err(Refused::First | Refused::Known(_)) => {}
                Err(refused) => return Err(silent(&refused)),
            }
        }
    }
}

/// It can't start, with what the store said.
fn silent(refused: &Refused) -> String {
    format!("the store doesn't answer: {refused}")
}

/// Random bytes, in hex.
fn random(bytes: usize) -> Result<String, String> {
    let mut made = vec![0u8; bytes];
    getrandom::fill(&mut made).map_err(|_| "this computer gives no random numbers".to_string())?;
    Ok(made.iter().map(|byte| format!("{byte:02x}")).collect())
}

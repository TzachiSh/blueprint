//! Tells of each step that takes long, while it still hangs and once more when it has ended, with all that hangs beside it
//! and what this computer says of its disk. A step is a span of `tracing` that has a `step`, whoever makes it.
//! A thread of its own looks and writes. The log can stand on the disk that is slow, and then only this thread waits for it.

use serde_json::{Map, Value, json};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::Write,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    thread,
    time::{Duration, Instant},
};
use tracing::{
    Subscriber,
    field::{Field, Visit},
    span::{Attributes, Id, Record},
};
use tracing_subscriber::{
    Layer,
    fmt::{
        format::Writer,
        time::{FormatTime, SystemTime},
    },
    layer::Context,
    registry::LookupSpan,
};

/// From here on a step is a slow one. What hangs is told at most once in this time: each line has all of it.
const LONG: Duration = Duration::from_secs(1);

/// So often it looks, and only while there is a step. All that ends together is one line.
const LOOK: Duration = Duration::from_millis(250);

/// So many steps are named in a line, the oldest first. Of the others it says how many.
const MOST: usize = 20;

/// The `id` of the ask, kept at its span for the steps inside.
struct Ask(String);

struct Step {
    ask: Option<String>,
    step: String,
    query: Option<String>,
    began: Instant,
    /// How it was with the disk when the thread first saw this step.
    disk: Option<Disk>,
    is_told: bool,
    answered: bool,
}

/// For so many microseconds since the computer started, some programs waited for a disk, or all that had work.
#[derive(Clone, Copy)]
struct Disk {
    at: Instant,
    some: u64,
    full: u64,
}

#[derive(Default)]
struct Steps {
    now: HashMap<u64, Step>,
    ended: Vec<(Step, Duration)>,
}

#[derive(Clone, Default)]
pub struct Slow(Arc<(Mutex<Steps>, Condvar)>);

impl Slow {
    pub fn start(file: File) -> std::io::Result<Self> {
        let slow = Self::default();
        let its = slow.clone();
        let name = thread::Builder::new().name("slow steps".into());
        name.spawn(move || {
            let mut told = None;
            loop {
                its.look(&file, &mut told);
                thread::sleep(LOOK);
            }
        })?;
        Ok(slow)
    }

    fn steps(&self) -> MutexGuard<'_, Steps> {
        self.0.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Nobody waits for this lock while something is read or written.
    fn look(&self, file: &File, told: &mut Option<Instant>) {
        let nothing = |steps: &mut Steps| steps.now.is_empty() && steps.ended.is_empty();
        drop(self.0.1.wait_while(self.steps(), nothing));
        let disk = Disk::now();

        let mut steps = self.steps();
        let ended = std::mem::take(&mut steps.ended);
        for step in steps.now.values_mut() {
            step.disk = step.disk.or(disk);
        }
        let is_new = |step: &Step| !step.is_told && step.began.elapsed() >= LONG;
        let mut hang = Vec::new();
        if told.is_none_or(|told| told.elapsed() >= LONG) && steps.now.values().any(is_new) {
            *told = Some(Instant::now());
            for step in steps.now.values_mut() {
                let took = step.began.elapsed();
                step.is_told |= took >= LONG;
                hang.push((step.told(took), took, step.disk));
            }
        }
        drop(steps);

        if !hang.is_empty() {
            write(file, "slow steps hang", hang, disk);
        }
        if !ended.is_empty() {
            let ended = ended.into_iter().map(|(step, took)| {
                let mut told = step.told(took);
                told["answered"] = step.answered.into();
                (told, took, step.disk)
            });
            write(file, "slow steps ended", ended.collect(), disk);
        }
    }
}

impl Step {
    fn told(&self, took: Duration) -> Value {
        let mut told = Map::new();
        for (name, value) in [("id", &self.ask), ("query", &self.query)] {
            if let Some(value) = value.as_ref().filter(|value| !value.is_empty()) {
                told.insert(name.into(), value.as_str().into());
            }
        }
        told.insert("step".into(), self.step.as_str().into());
        told.insert("ms".into(), json!(took.as_millis()));
        told.into()
    }
}

impl Disk {
    /// Linux says it, when it isn't turned off there. Nobody else does.
    fn now() -> Option<Self> {
        let said = fs::read_to_string("/proc/pressure/io").ok()?;
        let total = |kind: &str| {
            let line = said.lines().find(|line| line.starts_with(kind))?;
            line.split_once("total=")?.1.trim().parse().ok()
        };
        Some(Self {
            at: Instant::now(),
            some: total("some")?,
            full: total("full")?,
        })
    }
}

/// One line, like the others in this file. When it can't be written it is lost, and nothing else.
/// The library that writes the others would tell that on the error output, and break when that is full too.
fn write(
    mut file: &File,
    message: &str,
    mut steps: Vec<(Value, Duration, Option<Disk>)>,
    disk: Option<Disk>,
) {
    steps.sort_by_key(|(_, took, _)| std::cmp::Reverse(*took));
    let more = steps.len().saturating_sub(MOST);
    let since = steps.iter().filter_map(|(.., disk)| *disk);
    let since = since.min_by_key(|disk| disk.at);
    steps.truncate(MOST);
    let steps: Vec<_> = steps.into_iter().map(|(told, ..)| told).collect();
    // Empty where this computer doesn't say it, or when all was over before the thread looked.
    let disk = disk.zip(since).map(|(now, since)| {
        let ms = |now: u64, then: u64| now.saturating_sub(then) / 1000;
        json!({
            "of_ms": now.at.duration_since(since.at).as_millis(),
            "some_wait_ms": ms(now.some, since.some),
            "all_wait_ms": ms(now.full, since.full),
        })
    });
    let fields = json!({ "message": message, "steps": steps, "more": more, "disk": disk });
    let mut time = String::new();
    let _ = SystemTime.format_time(&mut Writer::new(&mut time));
    let line =
        json!({ "timestamp": time, "level": "WARN", "fields": fields, "target": module_path!() });
    let _ = file.write_all(format!("{line}\n").as_bytes());
}

/// What a span says of itself.
#[derive(Default)]
struct Said {
    id: Option<String>,
    step: Option<String>,
    query: Option<String>,
    answered: bool,
}

impl Visit for Said {
    fn record_str(&mut self, field: &Field, value: &str) {
        match field.name() {
            "id" => self.id = Some(value.into()),
            "step" => self.step = Some(value.into()),
            "query" => self.query = Some(value.into()),
            _ => {}
        }
    }

    fn record_bool(&mut self, field: &Field, value: bool) {
        self.answered |= field.name() == "answered" && value;
    }

    fn record_debug(&mut self, _: &Field, _: &dyn std::fmt::Debug) {}
}

impl<S: Subscriber + for<'a> LookupSpan<'a>> Layer<S> for Slow {
    fn on_new_span(&self, its: &Attributes<'_>, id: &Id, all: Context<'_, S>) {
        let mut said = Said::default();
        its.record(&mut said);
        let Some(span) = all.span(id) else { return };
        if let Some(ask) = said.id {
            span.extensions_mut().insert(Ask(ask));
        }
        let Some(step) = said.step else { return };
        let of = |span: tracing_subscriber::registry::SpanRef<'_, S>| {
            span.extensions().get::<Ask>().map(|Ask(id)| id.clone())
        };
        let step = Step {
            ask: span.scope().find_map(of),
            step,
            query: said.query,
            began: Instant::now(),
            disk: None,
            is_told: false,
            answered: false,
        };
        let mut steps = self.steps();
        // Else the thread looks by itself.
        let wakes = steps.now.is_empty();
        steps.now.insert(id.into_u64(), step);
        drop(steps);
        if wakes {
            self.0.1.notify_one();
        }
    }

    fn on_record(&self, id: &Id, its: &Record<'_>, _: Context<'_, S>) {
        let mut said = Said::default();
        its.record(&mut said);
        if said.answered
            && let Some(step) = self.steps().now.get_mut(&id.into_u64())
        {
            step.answered = true;
        }
    }

    fn on_close(&self, id: Id, _: Context<'_, S>) {
        let mut steps = self.steps();
        let Some(step) = steps.now.remove(&id.into_u64()) else {
            return;
        };
        let took = step.began.elapsed();
        if took >= LONG {
            steps.ended.push((step, took));
        }
    }
}

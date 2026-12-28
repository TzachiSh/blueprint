//! An answer as an agent reads it: what it can do now, with what that takes, and each text once.
//! In: an answer of the core. Out: lines. Only Blueprint's own begin at the edge, so no text of a plan looks like one.
//! What isn't named here is shown under its own name at the end of its part. So a new field gets lost only when
//! somebody takes it out here and says nothing of it.

use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
struct Page(String);

impl Page {
    fn line(&mut self, depth: usize, text: &str) {
        let edge = "  ".repeat(depth);
        for (n, line) in text.lines().enumerate() {
            // A second line of a text can't pass for the next entry.
            let more = if n > 0 { "    " } else { "" };
            self.0 += &format!("{edge}{more}{}\n", printable(line));
        }
    }

    fn part(&mut self, name: &str) {
        if !self.0.is_empty() {
            self.0 += "\n";
        }
        self.line(0, name);
    }

    fn named(&mut self, depth: usize, name: &str, text: Option<String>) {
        if let Some(text) = text {
            self.line(depth, &format!("{name}: {text}"));
        }
    }

    /// Whatever it is, with all that is in it. What is empty says nothing.
    fn any(&mut self, depth: usize, name: &str, value: &Value) {
        match value {
            Value::Null => {}
            Value::String(text) if text.is_empty() => {}
            Value::String(text) => self.line(depth, &format!("{name}: {text}")),
            Value::Array(all) if all.is_empty() => {}
            Value::Array(all) => match keys(value) {
                Some(keys) => self.line(depth, &format!("{name}: {keys}")),
                None => {
                    self.line(depth, &format!("{name}:"));
                    for one in all {
                        match one.as_str() {
                            Some(text) => self.line(depth + 1, &format!("- {text}")),
                            None => self.any(depth + 1, "-", one),
                        }
                    }
                }
            },
            Value::Object(all) if all.is_empty() => {}
            Value::Object(all) => {
                self.line(depth, &format!("{name}:"));
                all.iter()
                    .for_each(|(name, x)| self.any(depth + 1, name, x));
            }
            other => self.line(depth, &format!("{name}: {other}")),
        }
    }
}

/// A plan can hold what moves the cursor or colours the terminal of whoever reads it.
fn printable(line: &str) -> String {
    let one = |c: char| match c.is_control() && c != '\t' {
        true => c.escape_default().to_string(),
        false => c.to_string(),
    };
    line.chars().map(one).collect()
}

/// A list of names in one line, when each is a single word.
fn keys(list: &Value) -> Option<String> {
    let word =
        |one: &Value| Some(one.as_str()?.to_string()).filter(|x| !x.contains(char::is_whitespace));
    let words: Option<Vec<String>> = list.as_array()?.iter().map(word).collect();
    words
        .filter(|all| !all.is_empty())
        .map(|all| all.join(", "))
}

/// The fields of one thing. Each is taken out when it is said, and what is left is said by its name.
struct Fields(Map<String, Value>);

impl Fields {
    fn of(value: &Value) -> Self {
        Self(value.as_object().cloned().unwrap_or_default())
    }

    fn take(&mut self, name: &str) -> Value {
        self.0.remove(name).unwrap_or_default()
    }

    /// Not a text: it stays, and is said by its name.
    fn text(&mut self, name: &str) -> Option<String> {
        let text = self.0.get(name)?.as_str()?.to_string();
        self.0.remove(name);
        Some(text)
    }

    fn word(&mut self, name: &str) -> String {
        self.text(name).unwrap_or_default()
    }

    fn list(&mut self, name: &str) -> Option<String> {
        let words = keys(self.0.get(name)?)?;
        self.0.remove(name);
        Some(words)
    }

    fn is(&mut self, name: &str) -> bool {
        self.take(name) == true
    }

    fn rest(self, page: &mut Page, depth: usize) {
        self.0.iter().for_each(|(name, x)| page.any(depth, name, x));
    }
}

/// ` (large, can't be undone)`, of those that there are.
fn aside(all: &[&str]) -> String {
    let all: Vec<&str> = all.iter().copied().filter(|one| !one.is_empty()).collect();
    match all.is_empty() {
        true => String::new(),
        false => format!(" ({})", all.join(", ")),
    }
}

fn decision(page: &mut Page, one: &Value) {
    let mut one = Fields::of(one);
    let (key, about, weight) = (one.word("key"), one.word("about"), one.word("weight"));
    let lasting = if one.is("lasting") {
        "can't be undone"
    } else {
        ""
    };
    page.line(
        1,
        &format!("- {key}{}: {about}", aside(&[&weight, lasting])),
    );
    page.named(2, "Decided", one.text("decided"));
    page.named(2, "Why", one.text("why"));
    page.named(2, "Today", one.text("today"));
    for way in one.take("instead").as_array().into_iter().flatten() {
        let mut way = Fields::of(way);
        page.named(2, "Or", way.text("says"));
        page.named(3, "That means", way.text("means"));
        way.rest(page, 3);
    }
    page.named(2, "Lines that say it", one.list("settles"));
    one.rest(page, 2);
}

/// `screen` is what `read` gives of its plan.
fn line(page: &mut Page, depth: usize, one: &Value, screen: &Value) {
    let mut one = Fields::of(one);
    let key = one.word("key");
    one.take("step");
    let says = one.text("says");
    let shown = says.as_deref().unwrap_or_default();
    page.line(depth, &format!("- {key}: {shown}"));
    let depth = depth + 1;
    page.named(depth, "Detail", one.text("detail"));
    let mut check = Fields::of(&one.take("check"));
    page.named(depth, "Example", check.text("does"));
    page.named(depth, "Gives", check.text("gives"));
    check.rest(page, depth);
    page.named(depth, "No example, because", one.text("no_check"));
    let mut setting = Fields::of(&one.take("setting"));
    if let Some(name) = setting.text("name") {
        page.line(depth, &format!("Setting {name}: {}", setting.word("type")));
        page.named(depth, "Its default", setting.text("default"));
        match setting.take("secret") {
            Value::Null => {}
            secret if secret == true => page.line(depth, "It is a secret"),
            _ => page.line(depth, "It is no secret"),
        }
        setting.rest(page, depth);
    }
    if one.is("already") {
        page.line(depth, "It is so today, and has to stay so");
    }
    if one.is("ends") {
        page.line(depth, "This line ends: it holds no more");
    }
    page.any(depth, "Today", &screen["today"][&key]);
    if says.is_some() && says.as_deref() == screen["wrote"][&key]["says"].as_str() {
        page.line(depth, "The owner wrote this sentence");
    }
    one.rest(page, depth);
}

/// A step with its lines of the contract: all that somebody builds it from.
fn step(page: &mut Page, one: &Value, screen: &Value) {
    let mut one = Fields::of(one);
    let key = one.word("key");
    page.line(1, &format!("- {key}: {}", one.word("title")));
    page.named(2, "After", one.list("depends_on"));
    page.named(2, "Files, a guess", one.list("files"));
    page.named(2, "Inside, a guess", one.text("inside"));
    for check in one.take("checks").as_array().into_iter().flatten() {
        let mut check = Fields::of(check);
        page.named(2, "Check", check.text("does"));
        page.named(2, "Gives", check.text("gives"));
        check.rest(page, 2);
    }
    one.rest(page, 2);
    for of_it in entries(screen, "contract").filter(|x| x["step"] == key.as_str()) {
        line(page, 2, of_it, screen);
    }
}

fn setup(page: &mut Page, one: &Value, screen: &Value) {
    let mut one = Fields::of(one);
    let key = one.word("key");
    page.line(1, &format!("- {key}: {}", one.word("what")));
    page.named(2, "How", one.text("how"));
    let said = &screen["ready"][&key]["saw"];
    let not_ready = screen["not_ready"].as_array();
    if said.is_string() {
        // It counts for the text that they saw.
        let same = *said == screen["marks"][format!("setup/{key}")];
        page.line(
            2,
            match same {
                true => "The owner said that it is there",
                false => "The owner didn't say it of this text, only of an older one",
            },
        );
    } else if not_ready.is_some_and(|all| all.iter().any(|x| *x == key.as_str())) {
        page.line(2, "The owner didn't say yet that it is there");
    }
    one.rest(page, 2);
}

fn thing(page: &mut Page, one: &Value) {
    let mut one = Fields::of(one);
    let (key, name) = (one.word("key"), one.word("name"));
    let (label, state) = (one.word("label"), one.word("state"));
    page.line(1, &format!("- {key}{}: {name}", aside(&[&label, &state])));
    page.named(2, "What it is", one.text("about"));
    page.named(2, "Uses", one.list("uses"));
    one.rest(page, 2);
}

fn entries<'a>(screen: &'a Value, field: &str) -> impl Iterator<Item = &'a Value> + use<'a> {
    screen["plan"][field].as_array().into_iter().flatten()
}

/// The words of one side, and what became of them.
fn words(page: &mut Page, one: &Value) {
    let mut one = Fields::of(one);
    for name in ["name", "at", "id", "rev", "handled_rev"] {
        one.take(name);
    }
    let (n, by, on) = (one.take("n"), one.word("by"), one.word("on"));
    let how = match (one.is("chosen"), one.is("rewritten")) {
        (true, _) => ", another way",
        (_, true) => ", their own sentence",
        _ => "",
    };
    page.line(
        1,
        &format!("{n}. The {by} on {on}{how}: {}", one.word("words")),
    );
    let did = one.text("did");
    match (one.is("closed"), did) {
        (true, Some(did)) => page.line(2, &format!("{did}: {}", one.word("how"))),
        (true, None) => page.line(2, "closed"),
        _ => page.line(2, "open"),
    }
    one.rest(page, 2);
}

/// What else is agreed on the things of the plan. The build must not break it.
fn holds(page: &mut Page, screen: &Value) {
    let all = screen["holds"].as_object();
    let Some(all) = all.filter(|all| !all.is_empty()) else {
        return;
    };
    page.part("Also agreed on these things, and it has to stay so");
    for (key, says) in all {
        let mut one = says.clone();
        one["key"] = json!(key);
        line(page, 1, &one, &Value::Null);
    }
}

fn listed(page: &mut Page, title: &str, all: &Value, show: impl Fn(&mut Page, &Value)) {
    let Some(all) = all.as_array().filter(|all| !all.is_empty()) else {
        return;
    };
    page.part(title);
    all.iter().for_each(|one| show(page, one));
}

/// What `read` gives: the plan once, and on top what isn't as it was approved.
pub fn plan(screen: &Value) -> String {
    let mut page = Page::default();
    let mut left = Fields::of(screen);
    // The marks are for whoever presses, and who looked at what is the owner's. The others are said at their places.
    for name in [
        "view",
        "marks",
        "seen",
        "not_looked_at",
        "ready",
        "not_ready",
        "wrote",
        "today",
        "holds",
    ] {
        left.take(name);
    }
    let mut plan = Fields::of(&left.take("plan"));
    plan.take("v");
    let (id, title) = (plan.word("id"), plan.text("title"));
    page.named(0, &id, title);
    let (rev, stage, has) = (left.take("rev"), left.word("stage"), left.word("has"));
    page.line(
        0,
        &format!("It is {stage}, rev {rev}. Window {has} has it."),
    );
    if !left.take("stopped").is_null() {
        page.line(0, "The owner stopped the build.");
    }
    if !left.take("dropped").is_null() {
        page.line(0, "The owner dropped it, for good.");
    }
    let approved = left.take("approved");
    let changed = left.take("changed");
    let title = format!(
        "Not as approved in rev {}. This is how it was",
        approved["rev"]
    );
    listed(&mut page, &title, &changed, |page, place| {
        let place = place.as_str().unwrap_or_default();
        let (old, now) = (at(&approved["plan"], place), at(&screen["plan"], place));
        as_approved(page, place, old, now);
    });
    let said: BTreeSet<&str> = changed
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    for gone in left.take("gone").as_array().into_iter().flatten() {
        let mut gone = Fields::of(gone);
        let (line, decision) = (gone.text("line"), gone.text("decision"));
        let place = match (&line, &decision) {
            (Some(key), _) => format!("contract/{key}"),
            (_, Some(key)) => format!("decisions/{key}"),
            _ => String::new(),
        };
        if said.contains(place.as_str()) {
            continue;
        }
        let was = gone.word("was");
        page.line(0, &format!("Taken out, {place}: {was}"));
        gone.rest(&mut page, 1);
    }
    page.named(0, "To build now", left.list("next"));

    for (name, title) in [
        ("about", "About"),
        ("why", "Why"),
        ("today", "Today"),
        ("build", "How it is built"),
    ] {
        if let Some(text) = plan.text(name) {
            page.part(title);
            page.line(1, &text);
        }
    }
    listed(&mut page, "Decisions", &plan.take("decisions"), decision);
    let steps = plan.take("steps");
    let title = "Steps, each with its lines of the contract";
    listed(&mut page, title, &steps, |page, one| {
        step(page, one, screen)
    });
    let steps: BTreeSet<&str> = entries(screen, "steps")
        .filter_map(|one| one["key"].as_str())
        .collect();
    plan.take("contract");
    let without = entries(screen, "contract")
        .filter(|one| !one["step"].as_str().is_some_and(|x| steps.contains(x)));
    let title = "Lines of the contract whose step isn't there";
    listed(
        &mut page,
        title,
        &without.cloned().collect(),
        |page, one| {
            line(page, 1, one, screen);
            page.any(2, "Its step", &one["step"]);
        },
    );
    holds(&mut page, screen);
    let title = "What only the owner can set up";
    listed(&mut page, title, &plan.take("setup"), |page, one| {
        setup(page, one, screen);
    });
    listed(&mut page, "Things", &plan.take("things"), thing);
    listed(
        &mut page,
        "It assumes",
        &plan.take("assumes"),
        |page, one| {
            page.line(1, &format!("- {}", one.as_str().unwrap_or_default()));
        },
    );
    plan.0.retain(|_, x| !is_empty(x));
    if !plan.0.is_empty() {
        page.part("Also in the plan");
        plan.rest(&mut page, 1);
    }
    listed(&mut page, "What was said", &left.take("lines"), words);
    left.0.retain(|_, x| !is_empty(x));
    if !left.0.is_empty() {
        page.part("Also known");
        left.rest(&mut page, 1);
    }
    page.0
}

fn is_empty(value: &Value) -> bool {
    match value {
        Value::Array(all) => all.is_empty(),
        Value::Object(all) => all.is_empty(),
        other => other.is_null(),
    }
}

/// What `list` gives: a line for each plan.
pub fn list(answer: &Value) -> String {
    let mut page = Page::default();
    for one in answer["result"].as_array().into_iter().flatten() {
        let mut one = Fields::of(one);
        let (id, title) = (one.word("plan"), one.word("title"));
        let (stage, has) = (one.word("stage"), one.word("has"));
        let [steps, accepted, bugs] = ["steps", "accepted", "bugs"].map(|name| one.take(name));
        let title: Vec<&str> = title.split_whitespace().collect();
        let title = title.join(" ");
        let mut more = format!("{stage}, with window {has}, {accepted} of {steps} steps accepted");
        if bugs != 0 {
            more += &format!(", open bugs: {bugs}");
        }
        page.line(0, &format!("- {id} ({more}): {title}"));
        one.rest(&mut page, 2);
    }
    page.any(0, "These can't be read", &answer["unreadable"]);
    if page.0.is_empty() {
        page.line(0, "There is no plan yet.");
    }
    page.0
}

/// Any other answer, by the names of its fields. Also `list` where there is no project.
pub fn other(answer: &Value) -> String {
    let mut page = Page::default();
    let mut left = Fields::of(answer);
    left.take("id");
    if !left.is("ok") {
        let mut why = Fields::of(&left.take("why"));
        let (field, says) = (why.word("field"), why.word("says"));
        page.line(0, &format!("Refused, {field}: {says}"));
        page.named(0, "Instead", why.text("instead"));
        why.rest(&mut page, 0);
    }
    left.rest(&mut page, 0);
    if page.0.is_empty() {
        page.line(0, "Done.");
    }
    page.0
}

/// A place in a plan, as `write` names it.
fn at<'a>(plan: &'a Value, place: &str) -> Option<&'a Value> {
    let (field, key) = place.split_once('/').unwrap_or((place, ""));
    let whole = plan.get(field)?;
    match whole {
        _ if key.is_empty() => Some(whole),
        Value::Array(all) => all.iter().find(|one| one["key"] == key),
        _ => whole.get(key),
    }
}

/// What was approved in a place that isn't so any more: only what differs, by the names that `write` takes.
fn as_approved(page: &mut Page, place: &str, old: Option<&Value>, now: Option<&Value>) {
    let Some(old) = old else {
        return page.line(1, &format!("- {place}: it wasn't there"));
    };
    let (Some(was), Some(is)) = (old.as_object(), now.and_then(Value::as_object)) else {
        let gone = if now.is_none() {
            ", which is taken out"
        } else {
            ""
        };
        let mut old = old.clone();
        // It is in the name of the place.
        old.as_object_mut().and_then(|old| old.remove("key"));
        return page.any(1, &format!("- {place}{gone}"), &old);
    };
    page.line(1, &format!("- {place}:"));
    let changed = was.iter().filter(|(name, x)| is.get(*name) != Some(*x));
    changed.for_each(|(name, x)| page.any(2, name, x));
    let new: Vec<&str> = is
        .keys()
        .filter(|x| !was.contains_key(*x))
        .map(String::as_str)
        .collect();
    if !new.is_empty() {
        page.line(2, &format!("without: {}", new.join(", ")));
    }
}

/// The place that somebody wrote on, as it is now.
fn place(page: &mut Page, on: &str, screen: &Value) {
    let (field, key) = on.split_once('/').unwrap_or((on, ""));
    if field == "plan" {
        return page.line(1, "It is on the whole plan. `blueprint read` gives that.");
    }
    let Some(one) = at(&screen["plan"], on) else {
        return page.line(1, "That place isn't in the plan now.");
    };
    if key.is_empty() {
        return page.any(1, "It says now", one);
    }
    page.line(1, "It says now:");
    match field {
        "decisions" => {
            decision(page, one);
            let settles = one["settles"].as_array().into_iter().flatten();
            for key in settles {
                let mut lines = entries(screen, "contract");
                if let Some(one) = lines.find(|one| one["key"] == *key) {
                    line(page, 2, one, screen);
                }
            }
        }
        "contract" => line(page, 1, one, screen),
        "steps" => step(page, one, screen),
        "setup" => setup(page, one, screen),
        "things" => thing(page, one),
        _ => page.any(1, key, one),
    }
}

/// The open words of the owner, by their place.
fn owners_words(page: &mut Page, id: &str, items: &[&Value], screen: &Value) {
    let mut places: Vec<(&str, Vec<&Value>)> = Vec::new();
    for &item in items {
        let on = item["about"].as_str().or(item["on"].as_str());
        let on = on.unwrap_or_default();
        match places.iter_mut().find(|(other, _)| *other == on) {
            Some((_, all)) => all.push(item),
            None => places.push((on, vec![item])),
        }
    }
    for (on, all) in places {
        page.part(&format!("The owner on {on}"));
        for item in all {
            let mut item = Fields::of(item);
            let (n, words) = (item.take("line"), item.word("words"));
            let stands = at(&screen["plan"], on).is_some_and(|one| one["says"] == words.as_str());
            let how = match (item.is("chosen"), item.is("rewritten")) {
                (true, _) => ", they took another way",
                (_, true) if stands => {
                    ", they wrote this sentence into the contract, and it stands"
                }
                (_, true) => ", they wrote this sentence into the contract, and it isn't there now",
                _ => "",
            };
            page.line(1, &format!("{n}{how}: {words}"));
            let on = item.word("on");
            item.take("about");
            if let Some(yours) = on.strip_prefix("line/") {
                let mut said = screen["lines"].as_array().into_iter().flatten();
                let yours = said.find(|one| one["n"] == yours.parse().unwrap_or(0));
                page.any(
                    2,
                    "That answers you",
                    &yours.unwrap_or(&Value::Null)["words"],
                );
            }
            item.rest(page, 2);
        }
        place(page, on, screen);
    }
    let handled: Vec<String> = items
        .iter()
        .map(|item| {
            format!(
                r#"{{"n":{},"did":"done" or "not","how":"<your answer>"}}"#,
                item["line"]
            )
        })
        .collect();
    page.part("Then");
    page.line(
        1,
        "Write what this changes, with `blueprint write`. After it, or when nothing changes:",
    );
    page.line(
        1,
        &format!(
            r#"blueprint send {id} '{{"rev":<the newest>,"handled":[{}]}}'"#,
            handled.join(",")
        ),
    );
}

/// What came back from a review of this step.
fn came_back(page: &mut Page, key: &Value, screen: &Value) {
    let told = screen["told"].as_array().into_iter().flatten();
    for one in told.filter(|one| one["step"] == *key && one["state"] == "back") {
        page.any(2, "It came back", &one["text"]);
        page.any(2, "Its cause", &one["cause"]);
    }
}

fn build(page: &mut Page, item: &Value, screen: &Value) {
    let mut item = Fields::of(item);
    item.take("rev");
    let now = item.take("build");
    listed(page, "Build now", &now, |page, key| {
        for one in entries(screen, "steps").filter(|one| one["key"] == *key) {
            step(page, one, screen);
        }
        came_back(page, key, screen);
    });
    if !is_empty(&now) {
        holds(page, screen);
    }
    let waits = item.take("waits for the setup");
    listed(
        page,
        "It waits for the owner to set up",
        &waits,
        |page, key| {
            for one in entries(screen, "setup").filter(|one| one["key"] == *key) {
                setup(page, one, screen);
            }
        },
    );
    if !item.0.is_empty() {
        page.part("Where the steps stand");
        item.rest(page, 1);
    }
}

/// What `todo` gives, and for each plan that this window can go on with, what `read` gives of it. `over` are the plans
/// that ended: those of this window, and what ended during a wait.
pub fn todo(
    answer: &Value,
    screens: &BTreeMap<String, Value>,
    over: &BTreeSet<String>,
    work: bool,
) -> String {
    let mut page = Page::default();
    let stage = |id: &str| answer["stages"][id].as_str().unwrap_or_default();
    for id in over {
        page.line(0, &format!("{id} is {}.", stage(id)));
    }
    let mut elsewhere = 0;
    let mut seen = BTreeSet::new();
    for one in answer["result"].as_array().into_iter().flatten() {
        let id = one["plan"].as_str().unwrap_or_default();
        seen.insert(id);
        let Some(screen) = screens.get(id) else {
            elsewhere += u64::from(!is_done(stage(id)));
            continue;
        };
        let title = screen["plan"]["title"].as_str().unwrap_or_default();
        page.part(&format!(
            "{id} is {}, rev {}: {title}",
            stage(id),
            screen["rev"]
        ));
        if !screen["stopped"].is_null() {
            page.line(0, "The owner stopped the build.");
        }
        let items: Vec<&Value> = one["what"].as_array().into_iter().flatten().collect();
        let (said, others): (Vec<_>, Vec<_>) =
            items.into_iter().partition(|item| !item["line"].is_null());
        if !said.is_empty() {
            owners_words(&mut page, id, &said, screen);
        }
        for item in others {
            if item["write and send"].is_null() {
                build(&mut page, item, screen);
                continue;
            }
            page.line(
                0,
                "It is yours: `blueprint write`, and when it is whole, `blueprint send`.",
            );
            page.any(0, "Because another plan changed", &item["because"]);
        }
    }
    let stages = answer["stages"].as_object().into_iter().flatten();
    let waits = stages.filter(|(id, stage)| {
        !seen.contains(id.as_str()) && !is_done(stage.as_str().unwrap_or_default())
    });
    let waits: Vec<&str> = waits.map(|(id, _)| id.as_str()).collect();
    let plans = std::mem::take(&mut page);
    if !work {
        page.line(0, "There is nothing for you to do now.");
    }
    if !work && !over.is_empty() && waits.is_empty() && screens.is_empty() {
        page.line(0, "And nothing is left to wait for.");
    }
    if !waits.is_empty() {
        page.line(
            0,
            &format!("It is the owner's turn on: {}", waits.join(", ")),
        );
    }
    match elsewhere {
        0 => {}
        1 => page.line(0, "Another window has 1 more plan. Leave it alone."),
        n => page.line(
            0,
            &format!("Other windows have {n} more plans. Leave them alone."),
        ),
    }
    page.any(0, "These can't be read", &answer["unreadable"]);
    if !work && (!waits.is_empty() || !screens.is_empty()) {
        page.line(
            0,
            "To hear of them: `blueprint todo --wait 3600`, in the background. It needs no `mark`.",
        );
    }
    match plans.0.is_empty() || page.0.is_empty() {
        true => plans.0 + &page.0,
        false => plans.0 + "\n" + &page.0,
    }
}

/// Nothing more comes of it.
pub fn is_done(stage: &str) -> bool {
    stage == "done" || stage == "dropped"
}

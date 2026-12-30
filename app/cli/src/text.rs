//! An answer as an agent reads it: what it can do now, with what that takes, and each text once.
//! In: an answer of the core. Out: lines. Only Blueprint's own begin at the edge, so no text of a plan looks like one.
//! What isn't named here is shown under its own name at the end of its part. So a new field gets lost only when
//! somebody takes it out here and says nothing of it.
//!
//! It concludes nothing. A sentence says what somebody did, with what they saw or wrote then, or it shows what is
//! there. What is there comes from `at`, and never from what somebody did. That there is nothing is said only of what
//! was looked at.
//! Check: scripts/text.mjs has each sentence, and when it is true.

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
    // As JSON has it, so that what `blueprint write` takes stays that.
    let one = |c: char| match c.is_control() && c != '\t' {
        true => format!("\\u{:04x}", u32::from(c)),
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

/// What a plan has at a place, by the name that `blueprint write` takes. Of the plan as it is, or as it was approved.
fn at<'a>(plan: &'a Value, place: &str) -> Option<&'a Value> {
    let Some((field, key)) = place.split_once('/') else {
        return plan.get(place);
    };
    match &plan[field] {
        Value::Array(all) => all.iter().find(|one| one["key"] == key),
        other => other.get(key),
    }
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
    let says = one.word("says");
    page.line(depth, &format!("- {key}: {says}"));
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
    match screen["wrote"][&key]["says"].as_str() {
        Some(wrote) if wrote == says => page.line(depth, "The owner wrote this sentence"),
        wrote => page.named(depth, "The owner wrote here", wrote.map(Into::into)),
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
    let owner = match &screen["ready"][&key]["saw"] {
        Value::Null => "The owner doesn't say yet that it is there",
        saw if *saw == screen["marks"][format!("setup/{key}")] => "The owner said that it is there",
        _ => {
            "The owner said that it is there, and it was written anew since. It counts once they say it again"
        }
    };
    page.line(2, owner);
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
        (true, _) => ", a way that they took",
        (_, true) if by == "owner" => ", their own sentence",
        (_, true) => ", where the owner wrote a sentence",
        _ => "",
    };
    page.line(
        1,
        &format!("{n}. The {by} on {on}{how}: {}", one.word("words")),
    );
    let state = if one.is("closed") { "closed" } else { "open" };
    let did = one.text("did").unwrap_or(state.into());
    match one.text("how") {
        Some(how) => page.line(2, &format!("{did}: {how}")),
        None => page.line(2, &did),
    }
    one.rest(page, 2);
}

/// The last state of each step that somebody reported on, and who works on one now.
fn how_they_stand(page: &mut Page, reports: &Value, started: &Value) {
    if is_empty(reports) && is_empty(started) {
        return;
    }
    page.part("How the steps stand");
    for (place, how) in reports.as_object().into_iter().flatten() {
        let step = place.strip_prefix("steps/").unwrap_or(place);
        page.any(1, step, how);
    }
    for (step, one) in started.as_object().into_iter().flatten() {
        page.any(1, &format!("{step}, somebody works on it"), &one["text"]);
    }
}

/// One report on a step.
fn told(page: &mut Page, one: &Value) {
    let mut one = Fields::of(one);
    for name in ["at", "by", "rev"] {
        one.take(name);
    }
    let (step, state, text) = (one.word("step"), one.word("state"), one.word("text"));
    page.line(1, &format!("- {step}, {state}: {text}"));
    page.any(2, "Its cause", &one.take("cause"));
    page.any(2, "Its change", &one.take("change"));
    let handled = one.take("handled");
    let lines = handled.as_array().into_iter().flatten();
    let lines: Vec<String> = lines.map(Value::to_string).collect();
    page.any(2, "It handled the lines", &json!(lines.join(", ")));
    one.0.retain(|_, x| !is_empty(x));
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
    if !is_empty(&changed) {
        let rev = &approved["rev"];
        let since =
            format!("Not as approved in rev {rev}. There it was, as `blueprint write` takes it:");
        page.line(0, &since);
    }
    for place in changed.as_array().into_iter().flatten() {
        let place = place.as_str().unwrap_or_default();
        let gone = match at(&screen["plan"], place) {
            Some(_) => "",
            None => ", not in the plan now",
        };
        let was = match at(&approved["plan"], place) {
            Some(was) => was.to_string(),
            None => "not in the plan then".into(),
        };
        page.line(1, &format!("- {place}{gone}: {was}"));
    }
    for gone in left.take("gone").as_array().into_iter().flatten() {
        let mut gone = Fields::of(gone);
        let what = gone.text("line").or(gone.text("decision"));
        let was = gone.word("was");
        page.line(
            0,
            &format!("Taken out, {}: {was}", what.unwrap_or_default()),
        );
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
    how_they_stand(&mut page, &left.take("reports"), &left.take("started"));
    listed(&mut page, "What was reported", &left.take("told"), told);
    listed(&mut page, "What was said", &left.take("lines"), words);
    left.0.retain(|_, x| !is_empty(x));
    if !left.0.is_empty() {
        page.part("Also known");
        left.rest(&mut page, 1);
    }
    page.0
}

/// What `read` gives of one part: that part, and what it needs to be understood.
pub fn part(one: &Value) -> String {
    let mut page = Page::default();
    let mut left = Fields::of(one);
    // The mark is for whoever answers on it.
    left.take("saw");
    let (project, plan, title) = (left.word("project"), left.word("plan"), left.text("title"));
    page.named(
        0,
        &format!("{project}, plan {plan}"),
        Some(title.unwrap_or_default()),
    );
    page.line(
        0,
        &format!("It is {}, rev {}.", left.word("stage"), left.take("rev")),
    );
    page.named(0, "Why", left.text("why"));

    let (on, is, around) = (left.word("part"), left.take("is"), left.take("around"));
    let (field, key) = on.split_once('/').unwrap_or((&on, &on));
    let around: Vec<(&String, &Value)> = around.as_object().into_iter().flatten().collect();
    page.part(&on);
    if left.is("gone") {
        page.line(1, "It was taken out. The last that it said:");
        page.any(1, key, &is);
    } else if field == "line" {
        words(&mut page, &is);
    } else {
        let saw = &one["saw"];
        let ready = if left.is("ready") { saw } else { &Value::Null };
        let mut parts = Map::new();
        for (place, x) in around.iter().copied().chain([(&on, &is)]) {
            match place.split_once('/') {
                Some(("extensions", client)) => {
                    parts.insert("extensions".into(), json!({ client: x }));
                }
                Some((field, _)) => {
                    let all = parts.entry(field).or_insert_with(|| json!([]));
                    all.as_array_mut()
                        .into_iter()
                        .for_each(|all| all.push(x.clone()));
                }
                None => _ = parts.insert(place.clone(), x.clone()),
            }
        }
        let screen = json!({ "plan": parts, "marks": { on.as_str(): saw }, "ready": { key: { "saw": ready } } });
        place(&mut page, &on, &screen);
        if field == "contract" {
            page.any(2, "Its step", &is["step"]);
        }
    }
    left.take("ready");
    let was = left.take("was");
    if !was.is_null() {
        page.line(1, "It isn't as approved. There it said:");
        line(&mut page, 2, &was, &Value::Null);
    }
    // The lines of a decision and of a step stand under them already.
    let more = around
        .into_iter()
        .filter(|(place, _)| field == "line" || !place.starts_with("contract/"));
    let more: Vec<_> = more.collect();
    if !more.is_empty() {
        page.part("Around it");
    }
    for (place, one) in more {
        let (field, key) = place.split_once('/').unwrap_or((place, place));
        match field {
            "decisions" => decision(&mut page, one),
            "contract" => line(&mut page, 1, one, &Value::Null),
            "steps" => step(&mut page, one, &Value::Null),
            "things" => thing(&mut page, one),
            "line" => words(&mut page, one),
            // Whether something is set up isn't said here.
            _ => page.any(1, key, one),
        }
    }
    how_they_stand(&mut page, &left.take("reports"), &Value::Null);
    listed(&mut page, "What was reported", &left.take("told"), told);
    let title = if field == "line" {
        "What was said on it"
    } else {
        "Open words on it"
    };
    listed(&mut page, title, &left.take("lines"), words);
    left.0.retain(|_, x| !is_empty(x));
    if !left.0.is_empty() {
        page.part("Also known");
        left.rest(&mut page, 1);
    }
    page.0
}

/// What `todo` says when something changed each time while it read the plans of this window.
pub fn restless() -> String {
    "Something changed each time while this read, so it can't say how your plans stand. Ask `blueprint todo` again.\n"
        .into()
}

fn is_empty(value: &Value) -> bool {
    match value {
        Value::String(text) => text.is_empty(),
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
        // Whether its agent is there is for the owner's page. An agent does nothing by it.
        one.take("agent");
        let title: Vec<&str> = title.split_whitespace().collect();
        let title = title.join(" ");
        let mut more = format!("{stage}, with window {has}, {accepted} of {steps} steps accepted");
        if bugs != 0 {
            more += &format!(", open bugs: {bugs}");
        }
        page.line(0, &format!("- {id} ({more}): {title}"));
        one.rest(&mut page, 2);
    }
    if page.0.is_empty() && is_empty(&answer["unreadable"]) {
        page.line(0, "There is no plan yet.");
    }
    page.any(0, "These can't be read", &answer["unreadable"]);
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
        let code = why.word("code");
        page.line(0, &format!("Refused, {field}: {says} ({code})"));
        page.named(0, "Instead", why.text("instead"));
        // Its facts stand in the sentence. A program has them with `--json`, and also a field that nobody knows here.
    }
    left.rest(&mut page, 0);
    if page.0.is_empty() {
        page.line(0, "Done.");
    }
    page.0
}

/// The place that somebody wrote on, as it is now.
fn place(page: &mut Page, on: &str, screen: &Value) {
    if on == "plan" {
        return page.line(1, "It is on the whole plan. `blueprint read` gives that.");
    }
    let Some(one) = at(&screen["plan"], on) else {
        return page.line(1, "That place isn't in the plan now.");
    };
    if is_empty(one) {
        return page.line(1, "It is empty now.");
    }
    let Some((field, key)) = on.split_once('/') else {
        return page.any(1, "It says now", one);
    };
    page.line(1, "It says now:");
    match field {
        "decisions" => {
            decision(page, one);
            for key in one["settles"].as_array().into_iter().flatten() {
                let key = key.as_str().unwrap_or_default();
                match at(&screen["plan"], &format!("contract/{key}")) {
                    Some(one) => line(page, 2, one, screen),
                    None => page.line(2, &format!("- {key}: that line isn't in the plan now")),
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

/// The line that `on` names, when it was there before line `n`.
fn answered<'a>(on: &str, n: &Value, screen: &'a Value) -> Option<&'a Value> {
    let of: u64 = on.strip_prefix("line/")?.parse().ok()?;
    let mut said = screen["lines"].as_array()?.iter();
    said.find(|one| one["n"] == of && Some(of) < n.as_u64())
}

/// The open words of the owner, by their place.
fn owners_words(page: &mut Page, id: &str, items: &[&Value], screen: &Value) {
    let mut places: Vec<(&str, Vec<&Value>)> = Vec::new();
    for &item in items {
        // An answer is about what the first of its lines is on.
        let (mut on, mut n) = (item["on"].as_str().unwrap_or_default(), &item["line"]);
        while let Some(line) = answered(on, n, screen) {
            (on, n) = (line["on"].as_str().unwrap_or_default(), &line["n"]);
        }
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
            let how = match (item.is("chosen"), item.is("rewritten")) {
                (true, _) => ", they took this way",
                (_, true) => ", they wrote this sentence into the contract",
                _ => "",
            };
            page.line(1, &format!("{n}{how}: {words}"));
            let on = item.word("on");
            item.take("about");
            if let Some(line) = answered(&on, &n, screen) {
                let whose = match line["by"] == "agent" {
                    true => "That answers you",
                    false => "That is on their own words",
                };
                page.any(2, whose, &line["words"]);
            }
            item.rest(page, 2);
        }
        place(page, on, screen);
    }
    // It is still approved, so these are answers to steps that are stuck, and the agent goes on.
    if screen["stage"] == "approved" {
        return go_on(page, id, items, screen);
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

/// For each step, how a report names the answers of the owner.
fn go_on(page: &mut Page, id: &str, items: &[&Value], screen: &Value) {
    let mut steps: BTreeMap<&str, Vec<String>> = BTreeMap::new();
    for item in items {
        let step = item["about"].as_str().unwrap_or_default();
        let step = step.strip_prefix("steps/").unwrap_or(step);
        steps
            .entry(step)
            .or_default()
            .push(item["line"].to_string());
    }
    page.part("Then");
    page.line(
        1,
        "It is still approved. Go on with the step, and name these in your next report on it:",
    );
    for (step, lines) in steps {
        page.line(
            1,
            &format!(
                r#"blueprint report {id} '{{"rev":{},"step":"{step}","state":"built" or "stuck","text":"<what you made of them>","handled":[{}]}}'"#,
                screen["rev"],
                lines.join(",")
            ),
        );
    }
    page.line(
        1,
        "When they change what was agreed, `blueprint write` it first, `blueprint send` it, and wait for the approval.",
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
/// of this window that are done or dropped. All of it is of one moment.
pub fn todo(
    answer: &Value,
    screens: &BTreeMap<String, Value>,
    over: &[&str],
    work: bool,
) -> String {
    let mut page = Page::default();
    let stage = |id: &str| answer["stages"][id].as_str().unwrap_or_default();
    for id in over {
        page.line(0, &format!("{id} is {} now.", stage(id)));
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
    let unread = &answer["unreadable"];
    if !work {
        let of = match is_empty(unread) {
            true => "",
            false => " in the plans that can be read",
        };
        page.line(0, &format!("There is nothing for you to do now{of}."));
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
    page.any(0, "These can't be read", unread);
    // Words of the owner open a done plan again. Dropping is final.
    let can_come = over.iter().any(|id| stage(id) != "dropped");
    if !work && (!waits.is_empty() || !screens.is_empty() || can_come) {
        page.line(
            0,
            "To hear of them: `blueprint todo --wait 3600`, in the background. It needs no `mark`.",
        );
    } else if !work && is_empty(unread) {
        page.line(0, "You have no plan to wait for.");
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

//! The asks of the contract as commands: each that the key of the CLI may do. They come from the
//! schema. Only what the core can't do yet stands here by name.

use crate::{CLI_MAY, object};
use anyhow::Context;
use blueprint_sdk::contract::{
    ASKS, CLI, EXAMPLES,
    asks::{Capability, ReadArgsPart},
};
use clap::{Arg, ArgAction, ArgMatches, value_parser};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::{collections::BTreeSet, sync::LazyLock};

/// In the contract, and not in the core yet, with whatever needs `Search`. scripts/outside.mjs tries that these are
/// the ones.
const NOT_YET: &[&str] = &["things"];

/// What the core can't do yet of `report`. It comes with #10.
const REPORT_NOT_YET: &str = ". Not yet: `tried`, `noticed`, `bug` and `found`";

struct Shape {
    name: String,
    about: String,
    not_yet: bool,
    /// Its part of the schema.
    schema: Value,
}

/// One of contract/examples.json.
#[derive(Deserialize)]
struct Example {
    who: String,
    what: String,
    ask: Value,
    answer: Value,
}

/// In the order of the contract.
static ALL: LazyLock<Vec<Shape>> = LazyLock::new(|| {
    let schema: Value = serde_json::from_str(ASKS).unwrap_or_default();
    let may: Vec<String> = CLI_MAY.iter().map(ToString::to_string).collect();
    let refs = schema["oneOf"].as_array().into_iter().flatten();
    let asks = refs.filter_map(|one| schema.pointer(one["$ref"].as_str()?.strip_prefix('#')?));
    let mine = asks.filter(|ask| match ask["x-needs"].as_str() {
        Some(needs) => may.iter().any(|can| can == needs),
        None => true,
    });
    let shape = |ask: &Value| {
        let about = ask["description"].as_str().unwrap_or_default();
        let name = ask["properties"]["do"]["const"].as_str()?;
        let not_yet = ask["x-needs"] == json!(Capability::Search) || NOT_YET.contains(&name);
        Some(Shape {
            name: name.into(),
            about: match not_yet {
                true => format!("Not yet, this Blueprint can't do it: {about}"),
                false if name == "report" => format!("{about}{REPORT_NOT_YET}"),
                false => about.into(),
            },
            not_yet,
            schema: ask.clone(),
        })
    };
    mine.filter_map(shape).collect()
});

impl Shape {
    fn has(&self, field: &str) -> bool {
        !self.schema["properties"][field].is_null()
    }

    fn needs(&self, field: &str) -> bool {
        let needs = self.schema["required"].as_array();
        needs.is_some_and(|all| all.iter().any(|one| one == field))
    }

    /// The forms that the arguments can have. Most asks have one.
    fn forms(&self) -> Vec<&Value> {
        let args = &self.schema["properties"]["args"];
        let forms = match args["oneOf"].as_array() {
            Some(forms) => forms.iter().collect(),
            None => vec![args],
        };
        let some = |form: &&Value| {
            form["properties"]
                .as_object()
                .is_some_and(|p| !p.is_empty())
        };
        forms.into_iter().filter(some).collect()
    }

    /// The arguments that are a word or a number also go as `--name`, where there is one form.
    fn flags(&self) -> Vec<(&String, &Value)> {
        let forms = self.forms();
        let [form] = forms[..] else {
            return Vec::new();
        };
        let all = form["properties"].as_object().into_iter().flatten();
        all.filter(|(_, of)| of["type"] == "string" || of["type"] == "integer")
            .collect()
    }

    fn takes_a_part(&self) -> bool {
        self.schema["properties"]["args"]["properties"]["part"].is_object()
    }

    /// It is done once for each `id`.
    fn changes(&self) -> bool {
        self.schema["x-needs"] == json!(Capability::Write)
    }

    /// The most seconds that it can wait, when it can.
    fn longest_wait(&self) -> Option<u64> {
        self.schema["properties"]["args"]["properties"]["wait"]["maximum"].as_u64()
    }

    fn command(&self) -> clap::Command {
        let mut command = clap::Command::new(self.name.clone())
            .about(self.about.clone())
            .after_help(self.help());
        if self.has("project") {
            let help = "In place of the project of this folder";
            command = command.arg(
                Arg::new("project")
                    .long("project")
                    .value_name("NAME")
                    .help(help),
            );
        }
        if self.has("plan") {
            let help = match self.takes_a_part() {
                true => {
                    "The id of the plan, such as delete-user. Or the full id of a part, as the page copies it: \
                     shop/delete-user#decisions/orders. In quotes when the project has a space or another sign \
                     of the shell in its name"
                }
                false => "The id of the plan, such as delete-user",
            };
            command = command.arg(
                Arg::new("plan")
                    .value_name("PLAN")
                    .required(true)
                    .help(help),
            );
        }
        if !self.forms().is_empty() {
            let help = r"The arguments as JSON in single quotes, with each ' in it as '\'', or `-` for standard input";
            command = command.arg(Arg::new("args").value_name("ARGS").help(help));
        }
        if self.changes() {
            let help = "When the answer got lost: the id that the ask had. It is done once";
            command = command.arg(Arg::new("id").long("id").value_name("ID").help(help));
        }
        let help = "The answer as it is, for a program";
        command = command.arg(
            Arg::new("json")
                .long("json")
                .action(ArgAction::SetTrue)
                .help(help),
        );
        for (name, of) in self.flags() {
            let arg = Arg::new(format!("--{name}")).long(name.clone());
            let help = "The same as in ARGS";
            command = command.arg(match of["type"] == "integer" {
                true => {
                    let most = of["maximum"].as_u64().unwrap_or(u64::MAX);
                    let least = of["minimum"].as_u64().unwrap_or(0);
                    let what = match name.as_str() {
                        "wait" => {
                            "Come back once there is work for this window, or after so many seconds. \
                             With `mark` it also comes back when there is less to do than before"
                        }
                        _ => help,
                    };
                    arg.value_name("NUMBER")
                        .value_parser(value_parser!(u64).range(least..=most))
                        .help(what)
                }
                false => arg.value_name("TEXT").help(match name.as_str() {
                    "mark" => "The `mark` of the last answer",
                    _ => help,
                }),
            });
        }
        command
    }

    /// The form of the arguments, and an example of each.
    fn help(&self) -> String {
        let mut help = String::new();
        let forms = self.forms();
        if !forms.is_empty() {
            let one: Vec<String> = forms
                .iter()
                .map(|form| format!("  {}", show(form)))
                .collect();
            help += &format!("ARGS, where `?` can be left out:\n{}\n\n", one.join("\n"));
        }
        help += "Examples:";
        for (what, line) in self.examples() {
            help += &format!("\n  # {what}\n  {line}\n");
        }
        help.trim_end().into()
    }

    /// From the examples of the contract, of the CLI if there are any: one for each set of arguments.
    fn examples(&self) -> Vec<(String, String)> {
        let all: Vec<Example> = serde_json::from_str(EXAMPLES).unwrap_or_default();
        let went_well = |e: &&Example| e.ask["do"] == self.name && e.answer["ok"] == true;
        // The CLI names the project of the folder, so an example without one is of another ask.
        let as_here = |e: &&Example| e.ask["project"].is_string() == self.has("project");
        let mut seen = BTreeSet::new();
        let mut examples = Vec::new();
        let (mut mine, others): (Vec<_>, Vec<_>) = all
            .iter()
            .filter(went_well)
            .filter(as_here)
            .partition(|e| e.who == CLI);
        if mine.is_empty() {
            mine = others;
        }
        for example in mine {
            let args = &example.ask["args"];
            let names: BTreeSet<String> = match args.as_object() {
                Some(args) => args.keys().cloned().collect(),
                None => BTreeSet::new(),
            };
            if !seen.insert(names) {
                continue;
            }
            let mut line = format!("blueprint {}", self.name);
            if let Some(plan) = example.ask["plan"].as_str() {
                line += &format!(" {plan}");
            }
            let some = args.as_object().is_some_and(|args| !args.is_empty());
            if some {
                // As a shell takes it.
                line += &format!(" '{}'", args.to_string().replace('\'', r"'\''"));
            }
            examples.push((example.what.clone(), line));
        }
        examples
    }
}

/// A form in few words: `{ rev: number, step: text, change?: text }`.
fn show(of: &Value) -> String {
    let list = |of: &Value, between: &str| -> String {
        let all = of.as_array().into_iter().flatten().map(show);
        all.collect::<Vec<_>>().join(between)
    };
    if of["oneOf"].is_array() && of["properties"].is_null() {
        return list(&of["oneOf"], " or ");
    }
    if let Some(all) = of["enum"].as_array() {
        let all: Vec<String> = all.iter().map(ToString::to_string).collect();
        return all.join(" or ");
    }
    if !of["const"].is_null() {
        return of["const"].to_string();
    }
    match of["type"].as_str() {
        Some("integer") => "number".into(),
        Some("string") => "text".into(),
        Some("array") => format!("[{}]", show(&of["items"])),
        _ => {
            let fields = of["properties"].as_object().into_iter().flatten();
            let field = |(name, field): (&String, &Value)| {
                let needs = of["required"].as_array();
                let needs = needs.is_some_and(|all| all.iter().any(|one| one == name));
                format!(
                    "\"{name}\"{}: {}",
                    if needs { "" } else { "?" },
                    show(field)
                )
            };
            let mut fields: Vec<String> = fields.map(field).collect();
            if of["additionalProperties"].is_object() {
                fields.push(format!("<key>: {}", show(&of["additionalProperties"])));
            }
            match fields.is_empty() {
                // `guide` has the form of what stands in it.
                true => "{ ... }".into(),
                false => format!("{{ {} }}", fields.join(", ")),
            }
        }
    }
}

fn find(name: &str) -> Option<&'static Shape> {
    ALL.iter().find(|shape| shape.name == name)
}

pub fn is_one(name: &str) -> bool {
    find(name).is_some()
}

pub fn commands() -> impl Iterator<Item = clap::Command> {
    ALL.iter().map(Shape::command)
}

/// What stands under the guide: how each command is typed.
pub fn all_forms() -> String {
    let mut all = String::from("## The commands\n");
    let (later, now): (Vec<_>, Vec<_>) = ALL.iter().partition(|shape| shape.not_yet);
    for shape in now.into_iter().filter(|shape| shape.name != "guide") {
        let plan = if shape.has("plan") { " <plan>" } else { "" };
        let command = format!("blueprint {}{plan}", shape.name);
        let typed: Vec<String> = match shape.forms()[..] {
            [] => vec![format!("`{command}`")],
            ref forms => forms
                .iter()
                .map(|form| format!("`{command} '{}'`", show(form)))
                .collect(),
        };
        all += &format!("- {}. {}\n", typed.join(" or "), shape.about);
    }
    let later: Vec<String> = later.iter().map(|x| format!("`{}`", x.name)).collect();
    if !later.is_empty() {
        let later = later.join(", ");
        all += &format!("- This Blueprint can't do these yet: {later}\n");
    }
    all +=
        "\nWhat has `?` can be left out. What is a number or a text also goes as `--wait 3600`. ";
    all += "`blueprint --help` has them too, each with an example in its own.\n";
    all
}

/// `<project>/<plan>#<place>`, as the page copies it. Without the project, or without the place, it is one too.
struct FullId<'a> {
    project: Option<&'a str>,
    plan: &'a str,
    part: Option<&'a str>,
}

impl<'a> FullId<'a> {
    /// From its end, because the name of a project can have any sign. What stands after the last `#` and is no place
    /// belongs to that name.
    fn of(id: &'a str) -> Self {
        let cut = id.rsplit_once('#');
        let cut = cut.filter(|(_, place)| ReadArgsPart::try_from(*place).is_ok());
        let (whole, part) = match cut {
            Some((whole, place)) => (whole, Some(place)),
            None => (id, None),
        };
        let (project, plan) = match whole.rsplit_once('/') {
            Some((project, plan)) => (Some(project), plan),
            None => (None, whole),
        };
        Self {
            project,
            plan,
            part,
        }
    }
}

/// What somebody typed for one ask.
pub struct OneAsk {
    pub name: String,
    id: Option<String>,
    project: Option<String>,
    plan: Option<String>,
    /// JSON, or `-`.
    args: Option<String>,
    flags: Map<String, Value>,
    /// The answer as it is.
    pub json: bool,
}

impl OneAsk {
    pub fn from_words(name: &str, said: &ArgMatches) -> Result<Self, clap::Error> {
        let Some(shape) = find(name) else {
            return Err(clap::Error::new(clap::error::ErrorKind::InvalidSubcommand));
        };
        let text = |has: bool, id: &str| has.then(|| said.get_one::<String>(id).cloned()).flatten();
        let mut flags = Map::new();
        for (name, of) in shape.flags() {
            let id = format!("--{name}");
            let value = match of["type"] == "integer" {
                true => said.get_one::<u64>(&id).map(|n| json!(n)),
                false => said.get_one::<String>(&id).map(|text| json!(text)),
            };
            flags.extend(value.map(|value| (name.clone(), value)));
        }
        Ok(Self {
            name: name.into(),
            id: text(shape.changes(), "id"),
            project: text(shape.has("project"), "project"),
            plan: text(shape.has("plan"), "plan"),
            args: text(!shape.forms().is_empty(), "args"),
            flags,
            json: said.get_flag("json"),
        })
    }

    /// The ask, and how long to wait for work. Whoever says a `mark` waits for another thing than what was there with it, also for less, and the core does that.
    pub fn ask(self, here: Option<&str>) -> anyhow::Result<(Value, Option<u64>)> {
        let shape = find(&self.name).context("no such ask")?;
        let mut args = match self.args {
            Some(typed) => object(&typed, "ARGS")?,
            None => Map::new(),
        };
        args.extend(self.flags);
        let id = self.plan.as_deref().filter(|_| shape.takes_a_part());
        let id = id.map(FullId::of);
        let (mut project, mut plan) = (self.project.as_deref(), self.plan.as_deref());
        if let Some(id) = id {
            anyhow::ensure!(
                id.project.is_none() || project.is_none() || id.project == project,
                "The id names another project than --project. Leave out one of the two"
            );
            (project, plan) = (id.project.or(project), Some(id.plan));
            if let Some(part) = id.part {
                let there = args.insert("part".into(), json!(part));
                anyhow::ensure!(
                    there.is_none(),
                    "The part stands there twice. Leave out one of the two"
                );
            }
        }
        let project = project.or(here);
        anyhow::ensure!(
            project.is_some() || !shape.needs("project"),
            "This folder is in no project of Blueprint. The owner runs `blueprint add` in it, or name one with --project"
        );
        let mut ask = Map::from_iter([("do".to_string(), json!(self.name))]);
        if let Some(id) = self.id {
            ask.insert("id".into(), json!(id));
        }
        if let Some(project) = project.filter(|_| shape.has("project")) {
            ask.insert("project".into(), json!(project));
        }
        if let Some(plan) = plan {
            ask.insert("plan".into(), json!(plan));
        }
        // What is longer than it can be goes to the core as it is, which refuses it.
        let wait = args.get("wait").and_then(Value::as_u64);
        let most = shape.longest_wait();
        let alone = args.len() == 1;
        let wait = wait.filter(|wait| alone && most.is_some_and(|most| *wait <= most));
        if !args.is_empty() {
            ask.insert("args".into(), Value::Object(args));
        }
        Ok((Value::Object(ask), wait))
    }
}

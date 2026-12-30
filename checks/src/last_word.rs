//! What the owner said last at a line of the contract, with an approval or a sentence of their own, never changes in
//! silence. The stories are the changes that once did, and the game goes through a line's whole life in random order.

use crate::{
    answering::{P, done, not},
    passes::Harness,
    planning::{OWNER, Plan, line},
    ways::Dice,
};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};

fn with(says: &str, more: Value) -> Value {
    let mut line = line(says, "s2");
    let all = line.as_object_mut().unwrap();
    all.extend(more.as_object().unwrap().clone());
    json!({ P: line })
}

fn because(why: &str) -> Value {
    json!({ "short": { "was": [{ "line": "new-one/p", "why": why }] } })
}

/// They took "q" in place of their own "mine", and approved it.
async fn q_approved<H: Harness>(h: &H, more: Value) -> Plan<H::Store> {
    let plan = Plan::approved(h).await;
    let n = plan.rewrite("mine").await;
    plan.write(with("q", more)).await;
    plan.send(&[not(&n, "the law wants a password")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("Not done"), "{asked:?}");
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    plan.approve().await;
    plan
}

/// "Put it back" isn't done until it is back. A reason is not enough then, and other words on that place are no such wish.
pub async fn wanted_back_and_it_isnt<H: Harness>(on: impl Fn(&str) -> H) {
    let with_reason = |says: &str, why: &str| {
        let mut set = with(says, json!({}));
        set["short"] = because(why)["short"].clone();
        set
    };
    let line = |words: &str| vec![(P.to_string(), words.to_string())];
    let told = line("You approved \"p\" and want it back, and now it says \"q\"");
    for (name, back) in [("other-words", false), ("back", true)] {
        let plan = Plan::approved(&on(name)).await;
        assert_eq!(plan.sends(with_reason("q", "shorter")).await, []);
        let mut say = json!({ "on": P, "words": "Put it back" });
        if back {
            say["back"] = json!(true);
        }
        let n = plan.ok(OWNER, "say", say).await["n"].clone();
        plan.send(&[done(&n, "it is back")]).await;
        if !back {
            assert_eq!(plan.asked().await, []);
            plan.approve().await;
            continue;
        }
        assert_eq!(plan.asked().await, told);
        plan.cant_approve().await;
        // Another reason doesn't close it. The old text does.
        assert_eq!(plan.sends(with_reason("q", "really")).await, told);
        assert_eq!(plan.sends(with("p", json!({}))).await, []);
        plan.approve().await;
        // That wish is over with the approval.
        assert_eq!(plan.sends(with_reason("r", "anew")).await, []);
    }

    // On a line that they took already. The reason came with the `done`.
    let plan = Plan::approved(&on("on-a-line")).await;
    plan.hears(with("q", json!({}))).await;
    let say = json!({ "on": "line/1", "words": "Put it back", "back": true });
    let n = plan.ok(OWNER, "say", say).await["n"].clone();
    plan.write(with_reason("q", "shorter")).await;
    plan.send(&[done(&n, "it is back")]).await;
    assert_eq!(plan.asked().await, told);
    // With `not` they hear why, and nothing else.
    let say = json!({ "on": "line/3", "words": "Put it back", "back": true });
    let n = plan.ok(OWNER, "say", say).await["n"].clone();
    plan.send(&[not(&n, "the law")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("Not done"), "{asked:?}");
}

/// Once they approved another text there, that one is what they said last, and not their old sentence.
pub async fn an_approved_text_takes_the_place_of_their_sentence<H: Harness>(
    on: impl Fn(&str) -> H,
) {
    let none = || json!({});
    let plan = q_approved(&on("their-old-one"), none()).await;
    let words = plan.hears(with("mine", none())).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"mine\""),
        "{words}"
    );
    // They approve that, so now it is their sentence again, and a reason isn't enough to change it.
    plan.approve().await;
    let mut set = with("r", none());
    set["short"] = because("it is shorter")["short"].clone();
    let words = plan.hears(set).await;
    assert!(
        words.contains("You wrote \"mine\", and now it says \"r\""),
        "{words}"
    );

    let plan = q_approved(&on("another"), none()).await;
    let words = plan.hears(with("r", none())).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"r\""),
        "{words}"
    );
    // Back to what they approved: there is nothing to hear.
    assert_eq!(plan.sends(with("q", none())).await, []);
    // With a reason it is a change like any other.
    let mut set = with("s", none());
    set["short"] = because("it is shorter")["short"].clone();
    assert_eq!(plan.sends(set).await, []);
    plan.approve().await;

    let plan = q_approved(&on("ends"), json!({ "ends": true })).await;
    let words = plan.hears(with("q", none())).await;
    assert!(
        words.contains("You approved that \"q\" ends, and now it stays"),
        "{words}"
    );
}

/// A stop ends the building and takes nothing back. What they approved before it still counts.
pub async fn an_approval_that_they_stopped_still_counts<H: Harness>(on: impl Fn(&str) -> H) {
    let stop = json!({ "on": "plan", "stop": true });
    // What they heard and the reason that they had are from before the approval.
    let plan = Plan::approved(&on("stopped")).await;
    plan.hears(with("q", json!({}))).await;
    let mut set = with("p", json!({}));
    set["short"] = because("it was better")["short"].clone();
    assert_eq!(plan.sends(set).await, []);
    plan.approve().await;
    plan.ok(OWNER, "say", stop.clone()).await;
    let words = plan.hears(with("q", json!({}))).await;
    assert!(
        words.contains("You approved \"p\", and now it says \"q\""),
        "{words}"
    );

    // Nor does their old sentence count again, which they approved another text for.
    let plan = q_approved(&on("stopped-their-old-one"), json!({})).await;
    plan.ok(OWNER, "say", stop).await;
    let words = plan.hears(with("mine", json!({}))).await;
    assert!(
        words.contains("You approved \"q\", and now it says \"mine\""),
        "{words}"
    );
}

/// Their sentence stands anew each time that they write it. What they heard before was about the one before.
pub async fn the_same_sentence_again_is_a_new_one<H: Harness>(h: &H) {
    let plan = Plan::approved(h).await;
    let none = || json!({});
    for _ in 0..2 {
        let n = plan.rewrite("mine").await;
        plan.send(&[done(&n, "it fits")]).await;
        assert_eq!(plan.asked().await, []);
        let words = plan.hears(with("q", none())).await;
        assert!(words.contains("You wrote \"mine\""), "{words}");
    }
    // The agent says that it put their sentence back, and didn't.
    let n = plan.words(P, "Put it back").await;
    plan.send(&[done(&n, "it is back")]).await;
    let asked = plan.asked().await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].1.contains("You wrote \"mine\""), "{asked:?}");
    plan.cant_approve().await;
    // Put back before they answered: it isn't true any more.
    let asked = plan.sends(with("r", none())).await;
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert_eq!(plan.sends(with("mine", none())).await, []);
    // The agent says why not, and then something else stands there again.
    let n = plan.rewrite("ours").await;
    plan.write(with("q", none())).await;
    plan.send(&[not(&n, "it can't be")]).await;
    plan.take(&plan.todo(OWNER).await[0]["line"]).await;
    let words = plan.hears(with("r", none())).await;
    assert!(
        words.contains("You wrote \"ours\", and now it says \"r\""),
        "{words}"
    );
}

/// After they took one change, another one of the same line.
pub async fn the_next_change_is_another_one<H: Harness>(on: impl Fn(&str) -> H) {
    let set = |name: &str, more: Value| {
        let mut setting = json!({ "name": name, "type": "n" });
        let all = setting.as_object_mut().unwrap();
        all.extend(more.as_object().unwrap().clone());
        json!({ "setting": setting })
    };
    let days = |n: &str| set("DAYS", json!({ "default": n }));
    let secret = |name: &str| set(name, json!({ "secret": true }));
    let all = [
        ("default", json!({}), days("7"), days("9000"), "\"9000\""),
        (
            "secret",
            secret("A_KEY"),
            secret("B_KEY"),
            secret("C_KEY"),
            "\"C_KEY\"",
        ),
        (
            "stays",
            json!({ "ends": true }),
            json!({}),
            json!({ "detail": "no password" }),
            "\"no password\"",
        ),
    ];
    for (name, first, second, third, words) in all {
        let plan = Plan::sent(&on(name)).await;
        plan.sends(with("p", first)).await;
        plan.approve().await;
        plan.hears(with("p", second)).await;
        let heard = plan.hears(with("p", third)).await;
        assert!(heard.contains(words), "{name}: {heard}");
    }
    // Their own sentence, approved as ended, comes back with something of the agent.
    let plan = Plan::approved(&on("theirs")).await;
    let n = plan.rewrite("mine").await;
    plan.send(&[done(&n, "-")]).await;
    plan.approve().await;
    plan.hears(with("mine", json!({ "ends": true }))).await;
    plan.approve().await;
    let words = plan
        .hears(with("mine", json!({ "detail": "deletes all" })))
        .await;
    assert!(
        words.contains("it stays") && words.contains("\"deletes all\""),
        "{words}"
    );
}

/// Each thing in a line that counts, by its name. A line that isn't there has nothing.
type Flat = BTreeMap<String, Value>;

const SENTENCE: [&str; 2] = ["says", "ends"];

fn flat(line: Option<&Value>) -> Flat {
    let of = |all: &Map<String, Value>, before: &str| -> Flat {
        let all = all.iter();
        all.map(|(name, value)| (format!("{before}{name}"), value.clone()))
            .collect()
    };
    let Some(line) = line.and_then(Value::as_object) else {
        return Flat::new();
    };
    let mut all = of(line, "");
    all.retain(|name, _| !["key", "step", "check", "setting"].contains(&name.as_str()));
    if let Some(setting) = line.get("setting").and_then(Value::as_object) {
        all.extend(of(setting, "setting/"));
    }
    all
}

fn is_secret(line: &Flat) -> bool {
    line.get("setting/secret") == Some(&json!(true))
}

/// One thing that isn't as they said last, and how it has to be named in the words.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Otherwise {
    name: String,
    was: String,
    now: String,
    words: String,
}

impl Otherwise {
    fn is_of_the_sentence(&self) -> bool {
        self.name.is_empty() || SENTENCE.contains(&self.name.as_str())
    }
}

/// What the game knows of the owner's last word there: what the line has to be, whether the text is their own, and
/// whether nobody approved the rest of it yet.
#[derive(Clone, Debug)]
struct Last {
    line: Flat,
    is_theirs: bool,
    is_alone: bool,
}

impl Last {
    fn otherwise(&self, now: &Flat) -> Vec<Otherwise> {
        let one = |name: &str, words: String| {
            let show = |line: &Flat| line.get(name).map(Value::to_string).unwrap_or_default();
            Otherwise {
                name: name.into(),
                was: show(&self.line),
                now: show(now),
                words,
            }
        };
        if now.is_empty() {
            return vec![one("", "it is taken out".into())];
        }
        let names: BTreeSet<&String> = self.line.keys().chain(now.keys()).collect();
        let names = names.into_iter().filter(|name| {
            let is_free = self.is_alone && !SENTENCE.contains(&name.as_str());
            !is_free && self.line.get(*name) != now.get(*name)
        });
        let is_hidden = is_secret(&self.line) || is_secret(now);
        let all = names.map(|name| {
            let words = match (name.as_str(), now.get(name)) {
                ("ends", Some(_)) => "it ends".into(),
                ("ends", None) => "it stays".into(),
                ("setting/default", _) if is_hidden => "the default of its setting is ".into(),
                (_, None) => "is taken out".into(),
                (_, Some(value)) => value.to_string(),
            };
            one(name, words)
        });
        all.collect()
    }
}

/// How often something happened that the rule is about. A game where nothing does shows nothing.
#[derive(Debug, Default)]
pub struct Seen {
    pub approved: u64,
    /// A stop takes back nothing of what they approved.
    pub stopped: u64,
    /// What wasn't as they said last when they approved: they had heard it, or it had a reason.
    pub heard: u64,
    pub reasoned: u64,
    /// Of these: their own sentence, an older one of theirs in place of what they approved, a line that ends or stays,
    /// one that was taken out, and a setting with a secret.
    pub theirs: u64,
    pub older: u64,
    pub ends: u64,
    pub gone: u64,
    pub secret: u64,
}

fn any_line(dice: &mut Dice, life: &Life) -> Value {
    let sentences: Vec<&str> = life.sentences.iter().map(String::as_str).collect();
    // They approved another text, and an older one of theirs comes back.
    let is_older = life.last.is_some() && !life.is_theirs() && dice.below(2) == 0;
    let says = match is_older && !sentences.is_empty() {
        true => dice.one(&sentences),
        false => {
            let new = sentences.iter().rev().take(3).copied();
            let new: Vec<&str> = new.chain(["p", "q", "r"]).collect();
            dice.one(&new)
        }
    };
    let more = match dice.below(9) {
        0..3 => json!({ "detail": dice.one(&["d-1", "d-2"]) }),
        3 => json!({ "later": dice.one(&["l-1", "l-2"]) }),
        4 => {
            json!({ "setting": { "name": "DAYS", "type": "n", "default": dice.one(&["v-1", "v-2"]) } })
        }
        5 => {
            json!({ "setting": { "name": dice.one(&["A_KEY", "B_KEY", "C_KEY"]), "type": "n", "secret": true } })
        }
        6 => {
            json!({ "setting": { "name": "A_KEY", "type": "n", "secret": false, "default": dice.one(&["hush-1", "hush-2"]) } })
        }
        7 => json!({ "ends": true }),
        _ => json!({}),
    };
    with(says, more)[P].clone()
}

/// One thing in the line that stands there is another one now.
fn a_bit_more(dice: &mut Dice, line: &Value) -> Value {
    let mut line = line.clone();
    line.as_object_mut().unwrap().shift_remove("key");
    let is_setting = line.get("setting").is_some() && dice.below(3) > 0;
    match line.get_mut("setting") {
        Some(setting) if is_setting => {
            if setting["secret"] == true {
                setting["name"] = json!(dice.one(&["A_KEY", "B_KEY", "C_KEY"]));
            } else if setting["secret"] == false {
                setting["default"] = json!(dice.one(&["hush-1", "hush-2"]));
            } else {
                setting["default"] = json!(dice.one(&["v-1", "v-2", "v-3"]));
            }
        }
        _ if dice.below(2) == 0 => line["detail"] = json!(dice.one(&["d-1", "d-2"])),
        _ => line["says"] = json!(dice.one(&["p", "q", "r"])),
    }
    line
}

/// The line as they said it last, written by the agent.
fn unflat(line: &Flat) -> Value {
    let mut all = json!({});
    for (name, value) in line {
        match name.strip_prefix("setting/") {
            Some(name) => all["setting"][name] = value.clone(),
            None => all[name] = value.clone(),
        }
    }
    with("", all)[P].clone()
}

fn words(line: &Value) -> &str {
    line["words"].as_str().unwrap()
}

fn is_not(line: &Value) -> bool {
    words(line).starts_with("Not done")
}

/// Everything that a game keeps for itself.
struct Life {
    last: Option<Last>,
    approved: Flat,
    /// Their newest sentence, and all of them.
    mine: Option<String>,
    sentences: Vec<String>,
    /// The line of the contract, as it was when the agent said this.
    about: BTreeMap<u64, Flat>,
    /// What they heard since they said it last, and by which lines of the agent.
    heard: BTreeMap<Otherwise, BTreeSet<u64>>,
    why: Option<&'static str>,
    old_why: Option<&'static str>,
}

impl Life {
    fn otherwise(&self, now: &Flat) -> Vec<Otherwise> {
        self.last
            .as_ref()
            .map_or(Vec::new(), |last| last.otherwise(now))
    }

    fn is_theirs(&self) -> bool {
        self.last.as_ref().is_some_and(|last| last.is_theirs)
    }

    fn wrote(&mut self, says: &str) {
        let mut line = self.approved.clone();
        let is_alone = line.is_empty();
        line.remove("ends");
        line.insert("says".into(), json!(says));
        self.last = Some(Last {
            line,
            is_theirs: true,
            is_alone,
        });
        self.heard.retain(|one, _| !one.is_of_the_sentence());
        self.mine = Some(says.into());
        self.sentences.push(says.into());
    }

    fn approved(&mut self, line: &Flat) {
        let is_mine = line.get("says").and_then(Value::as_str) == self.mine.as_deref();
        self.last = (!line.is_empty()).then(|| Last {
            line: line.clone(),
            is_theirs: is_mine && !line.contains_key("ends"),
            is_alone: false,
        });
        self.approved = line.clone();
        self.heard.clear();
        self.old_why = self.why;
    }

    /// They took it, or answered.
    fn hears(&mut self, line: &Value) {
        let n = line["n"].as_u64().unwrap();
        let about = self.about.get(&n).cloned().unwrap_or_default();
        for one in self.otherwise(&about) {
            let own = self.is_theirs() && one.is_of_the_sentence();
            let is_named = match is_not(line) {
                true => own && line["rewritten"] == true,
                false => {
                    words(line).contains(&one.words)
                        && (!own || words(line).starts_with("You wrote"))
                }
            };
            if is_named {
                self.heard.entry(one).or_default().insert(n);
            }
        }
    }

    /// The agent said `done` to an answer. What they had heard on that line counts no more, when it is still so.
    fn done(&mut self, answer: &Value) {
        let n = answer["n"].as_u64().unwrap();
        let on = answer["on"].as_str().unwrap();
        for lines in self.heard.values_mut() {
            lines.retain(|line| on != format!("line/{line}") && (on != P || *line > n));
        }
    }

    /// What is wrong with what they are told after a `send`.
    fn is_told_wrong(&self, now: &Flat, told: &[&Value]) -> Option<&'static str> {
        let all = self.otherwise(now);
        let told = match told {
            [] => return None,
            [one] => words(one),
            _ => return Some("two lines about one change"),
        };
        let Some(last) = self.last.as_ref().filter(|_| !all.is_empty()) else {
            return Some("a line, and all is as they said last");
        };
        let texts = [last.line.get("says"), self.approved.get("says")];
        let mut texts = texts.into_iter().flatten();
        if !texts.any(|text| told.contains(&text.to_string())) {
            return Some("the line hasn't the text that they said last");
        }
        let is_hidden = is_secret(&last.line) || is_secret(now);
        (is_hidden && told.contains("hush")).then_some("the value beside a secret is in the words")
    }

    /// What they approve now in silence.
    fn silent(&self, now: &Flat, seen: &mut Seen) -> Option<Otherwise> {
        let is_new = |why: &str| self.old_why.map(str::trim) != Some(why.trim());
        let has_reason = self.why.is_some_and(is_new);
        let last = self.last.as_ref()?;
        let with_secret = is_secret(&last.line) || is_secret(now);
        for one in self.otherwise(now) {
            let own = self.is_theirs() && one.is_of_the_sentence();
            let mut sentences = self.sentences.iter();
            let is_older = !own && sentences.any(|x| one.now == format!("{x:?}"));
            seen.theirs += u64::from(own);
            seen.older += u64::from(is_older);
            seen.ends += u64::from(one.name == "ends");
            seen.gone += u64::from(one.name.is_empty());
            seen.secret += u64::from(with_secret && one.name.starts_with("setting/"));
            if has_reason && !own {
                seen.reasoned += 1;
            } else if self.heard.get(&one).is_some_and(|by| !by.is_empty()) {
                seen.heard += 1;
            } else {
                return Some(one);
            }
        }
        None
    }
}

fn open<'a>(lines: &'a [Value], by: &str) -> Vec<&'a Value> {
    let lines = lines.iter();
    lines
        .filter(|x| x["by"] == by && x["closed"] == false)
        .collect()
}

/// One line of the contract through its whole life, in any order: the owner writes it, the agent changes it, takes it out
/// and puts it back, with a reason or without, and the owner takes, answers, stops and approves. The game keeps for
/// itself what they said last there and what they heard.
///
/// At each approval, everything that isn't as they said last was heard, or has a reason. And they never hear what isn't
/// so, nor the same change twice at once, nor what is secret.
pub async fn a_lines_whole_life<H: Harness>(h: &H, seed: u64) -> Seen {
    let mut dice = Dice(seed);
    let plan = Plan::sent(h).await;
    // So that the line can go.
    let mut checked = json!({ "title": "t", "depends_on": ["s1"] });
    checked["checks"] = json!([{ "does": "d", "gives": "g" }]);
    let decision =
        crate::answering::settling(crate::answering::decided("a", &["b"]), &["new-one/m"]);
    plan.sends(json!({ "steps/s2": checked, "decisions/d": decision }))
        .await;
    let mut life = Life {
        last: None,
        approved: Flat::new(),
        mine: None,
        sentences: Vec::new(),
        about: BTreeMap::new(),
        heard: BTreeMap::new(),
        why: None,
        old_why: None,
    };
    let mut seen = Seen::default();
    let mut log: Vec<String> = Vec::new();
    for turn in 0..120 {
        let see = plan.see().await;
        let contract = see["plan"]["contract"].as_array().unwrap();
        let line = contract.iter().find(|x| x["key"] == "new-one/p");
        let now = flat(line);
        let lines = see["lines"].as_array().unwrap();
        let (agents, owners) = (open(lines, "agent"), open(lines, "owner"));
        let is_mine = life.mine.as_deref() == now.get("says").and_then(Value::as_str);
        let stands = is_mine && !now.contains_key("ends");
        match dice.below(100) {
            // Seldom once they approved another text over theirs, so that its life goes on too.
            2..9 if !life.is_theirs() && !life.sentences.is_empty() => {}
            // One line in four they never write.
            0..9 if line.is_some() && !seed.is_multiple_of(4) => {
                let other = format!("mine {turn}");
                let says = dice.one(&["mine", "ours", &other]);
                if now["says"] != says {
                    log.push(format!("the owner writes {says}"));
                    plan.rewrite(says).await;
                    life.wrote(says);
                }
            }
            36..42 if !life.is_theirs() => {
                if let Some(last) = &life.last {
                    log.push("back to what they said last".into());
                    plan.write(json!({ P: unflat(&last.line) })).await;
                }
            }
            9..42 => match dice.below(9) {
                0 if line.is_some() => {
                    log.push("taken out".into());
                    plan.remove(&[P]).await;
                }
                1..4 if line.is_some() => {
                    let line = a_bit_more(&mut dice, line.unwrap());
                    log.push(format!("the agent changes a bit: {line}"));
                    plan.write(json!({ P: line })).await;
                }
                _ => {
                    let line = any_line(&mut dice, &life);
                    log.push(format!("the agent writes {line}"));
                    plan.write(json!({ P: line })).await;
                }
            },
            42..47 => {
                life.why = dice.one(&[None, Some("r1"), Some("r2"), Some(" r1 "), Some("r2\n")]);
                log.push(format!("the reason {:?}", life.why));
                let short = json!({ "short": { "was": [] } });
                plan.write(life.why.map_or(short, because)).await;
            }
            47..75 if !agents.is_empty() => {
                let line = dice.one(&agents);
                let at = format!("line/{}", line["n"]);
                let on = dice.one(&["", "", "", &at, P]);
                log.push(format!("{at}, answered on {on:?}: {}", words(line)));
                match on {
                    "" => plan.take(&line["n"]).await,
                    on => _ = plan.words(on, "Put it back").await,
                }
                if on != P && line["on"] == P {
                    life.hears(line);
                }
            }
            75..78 => {
                log.push("words on its place".into());
                plan.words(P, "Put it back").await;
            }
            47..60 if see["stage"] == "approved" => {
                log.push("stop".into());
                let stop = json!({ "on": "plan", "stop": true });
                plan.ok(OWNER, "say", stop).await;
                seen.stopped += 1;
            }
            60.. if see["stage"] == "approved" => {
                let line = any_line(&mut dice, &life);
                log.push(format!("the agent changes what is approved: {line}"));
                plan.write(json!({ P: line })).await;
            }
            47.. if see["stage"] == "writing" || !owners.is_empty() => {
                let mut handled = Vec::new();
                for line in &owners {
                    let is_done = match line["rewritten"] == true {
                        true => stands,
                        false => dice.below(3) > 0,
                    };
                    if is_done && line["rewritten"] != true {
                        life.done(line);
                    }
                    let did = if is_done { done } else { not };
                    handled.push(did(&line["n"], "h"));
                }
                log.push(format!("send {}", json!(handled)));
                plan.send(&handled).await;
                let after = plan.see().await["lines"].clone();
                let after = open(after.as_array().unwrap(), "agent")
                    .into_iter()
                    .cloned()
                    .collect::<Vec<_>>();
                for line in &after {
                    let n = line["n"].as_u64().unwrap();
                    if n > lines.len() as u64 || !is_not(line) {
                        life.about.insert(n, now.clone());
                    }
                }
                let told = after.iter().filter(|x| x["on"] == P && !is_not(x));
                let told: Vec<&Value> = told.collect();
                let wrong = life.is_told_wrong(&now, &told);
                assert_eq!(wrong, None, "seed {seed}: {told:?}\n{}", log.join("\n"));
            }
            47..73
                if see["stage"] == "with the owner"
                    && line.is_some()
                    && !life.otherwise(&now).is_empty() =>
            {
                let line = a_bit_more(&mut dice, line.unwrap());
                log.push(format!("they heard it, and now a bit more: {line}"));
                plan.write(json!({ P: line })).await;
            }
            47.. if see["stage"] == "with the owner" && agents.is_empty() => {
                log.push("approve".into());
                plan.approve().await;
                seen.approved += 1;
                let silent = life.silent(&now, &mut seen);
                assert_eq!(
                    silent,
                    None,
                    "seed {seed}: approved in silence\n{}",
                    log.join("\n")
                );
                life.approved(&now);
            }
            _ => {}
        }
    }
    seen
}

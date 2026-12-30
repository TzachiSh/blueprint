//! The keys, codes and passwords that this Blueprint knows, so that no refusal and no line of the log repeats one.
//! What a client writes into the wrong field can be such a one: the name of a step, of a window, or an `id`.
//! One that belongs to something else can't be told from any other text. So whoever refuses gives back only what has the
//! form of a name or a key: see fault.rs.

use crate::No;
use serde_json::Value;

/// A shorter one would also hide parts of ordinary words.
const SHORTEST: usize = 8;

#[derive(Default)]
pub struct Secrets(Vec<String>);

impl Secrets {
    pub fn add(&mut self, more: impl IntoIterator<Item = String>) {
        let long = |one: &String| one.chars().count() >= SHORTEST;
        self.0.extend(more.into_iter().filter(long));
        // One that has another one in it goes first, so that nothing of it is left.
        self.0.sort_by_key(|one| std::cmp::Reverse(one.len()));
    }

    /// `key`: the one that came with the ask, which nobody may have let in.
    pub fn is_in(&self, key: &str, text: &str) -> bool {
        self.all(key).any(|one| text.contains(one))
    }

    pub fn hide(&self, key: &str, text: &str) -> String {
        self.all(key)
            .fold(text.into(), |text: String, one| text.replace(one, "..."))
    }

    /// A refusal on its way out, before anything is said of it. Each text that a client may have written comes here
    /// whole, and only here one is made shorter: a secret that was cut can't be found any more.
    pub fn clean(&self, key: &str, no: No) -> No {
        let details = no.details.into_iter();
        let others = no.others.into_iter();
        No {
            field: self.hide(key, &no.field),
            details: details
                .map(|(name, fact)| (name, self.shown(key, name, fact)))
                .collect(),
            others: others.map(|one| self.clean(key, one)).collect(),
            code: no.code,
        }
    }

    fn shown(&self, key: &str, name: &str, fact: Value) -> Value {
        match fact {
            Value::String(text) => short(name, &self.hide(key, &text)).into(),
            Value::Array(all) => {
                let all = all.into_iter().map(|one| self.shown(key, name, one));
                all.collect()
            }
            Value::Object(all) => {
                let all = all.into_iter().map(|(name, one)| {
                    let one = self.shown(key, &name, one);
                    (name, one)
                });
                all.collect()
            }
            other => other,
        }
    }

    fn all<'a>(&'a self, key: &'a str) -> impl Iterator<Item = &'a str> {
        let sent = Some(key).filter(|key| key.chars().count() >= SHORTEST);
        sent.into_iter().chain(self.0.iter().map(String::as_str))
    }
}

/// The words of a line and the way of a circle can be long.
fn short(name: &str, text: &str) -> String {
    let longest = match name {
        "about" => 100,
        "way" => 300,
        _ => return text.into(),
    };
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match text.char_indices().nth(longest) {
        Some((at, _)) => format!("{}...", text[..at].trim_end()),
        None => text,
    }
}

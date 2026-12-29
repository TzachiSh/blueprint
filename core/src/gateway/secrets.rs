//! The keys, codes and passwords that this Blueprint knows, so that no refusal and no line of the log repeats one.
//! What a client writes into the wrong field can be such a one: the name of a step, of a window, or an `id`.
//! One that belongs to something else can't be told from any other text. So whoever refuses gives back only what has the
//! form of a name or a key: see fault.rs.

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

    /// In every text of it, and in the names of its fields.
    pub fn hide_in(&self, key: &str, value: Value) -> Value {
        match value {
            Value::String(text) => self.hide(key, &text).into(),
            Value::Array(all) => all.into_iter().map(|one| self.hide_in(key, one)).collect(),
            Value::Object(all) => all
                .into_iter()
                .map(|(name, one)| (self.hide(key, &name), self.hide_in(key, one)))
                .collect(),
            other => other,
        }
    }

    fn all<'a>(&'a self, key: &'a str) -> impl Iterator<Item = &'a str> {
        let sent = Some(key).filter(|key| key.chars().count() >= SHORTEST);
        sent.into_iter().chain(self.0.iter().map(String::as_str))
    }
}

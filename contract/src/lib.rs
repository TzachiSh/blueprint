//! The types of the contract, made from its two schemas when this is built. None of them is written by hand.
//! A field that a type doesn't know is kept in `extra` and goes out again.
//! Maps are kept in order, so the same answer is written the same each time.

/// Every ask, and `Answer`.
pub mod asks {
    typify::import_types!(
        schema = "asks.schema.json",
        map_type = ::std::collections::BTreeMap,
    );
}

/// What an agent writes.
pub mod plan {
    typify::import_types!(
        schema = "plan.schema.json",
        map_type = ::std::collections::BTreeMap,
    );
}

pub mod errors;

/// The schemas as text, for whoever has to say which field is wrong.
pub const ASKS: &str = include_str!("../asks.schema.json");
pub const PLAN: &str = include_str!("../plan.schema.json");

/// A real ask and answer of each kind, in the order in which one plan goes through.
pub const EXAMPLES: &str = include_str!("../examples.json");

/// How to write a plan, for the agent.
pub const GUIDE: &str = include_str!("../guide.md");

/// What stands under it, above the form itself, which is made from `PLAN`.
pub const FORM: &str = include_str!("../form.md");

/// The one sentence that sends an agent to the guide.
pub const HELLO: &str = include_str!("../hello.txt");

/// The version of the contract.
pub const VERSION: &str = "0.9";

// The names on the wire. Where a file can't read them from here, scripts/rules.sh compares them.

/// Takes an ask.
pub const ASK_PATH: &str = "/ask";

/// Gives the page its key, for a code that works once.
pub const ENTER_PATH: &str = "/enter";

/// Says which parts are up.
pub const HEALTH_PATH: &str = "/health";

/// The header with the name of the window.
pub const WINDOW: &str = "blueprint-window";

/// The first two connections, and the names of the files with their keys.
pub const PAGE: &str = "page";
pub const CLI: &str = "cli";

/// The subject of NATS on which "look again" is said.
pub const BELL: &str = "blueprint.again";

/// What `grant` gets in place of a key: `sha256:` and its SHA-256 in hex.
pub fn seal(key: &str) -> String {
    use sha2::{Digest, Sha256};
    let hash = Sha256::digest(key.as_bytes());
    let hex: String = hash.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("sha256:{hex}")
}

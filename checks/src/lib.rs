//! Checks from outside. It isn't part of what ships.
//! - The stories: each speaks only by asks, as contract/trial/story.py does.
//! - The random games, as contract/trial/fuzz.py and games.py play them.
//! - What every store has to pass, whoever wrote it.
//! - The smallest real store, in one file, so that the core can be checked without Dolt.
//!
//! The app runs `passes`, what every store has to pass, again on Dolt: app/src/checks.rs.

pub mod agents;
pub mod answering;
pub mod last_word;
pub mod moved;
pub mod passes;
pub mod planning;
pub mod refusals;
pub mod store;
pub mod way_in;
pub mod ways;

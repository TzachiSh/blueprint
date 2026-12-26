//! A trace that can't be written, in a program of its own: `tracing` keeps what it learned of the first subscriber.

use blueprint_checks::passes::Harness;
use blueprint_checks::planning;
use blueprint_checks::store::{Small, spoil};
use blueprint_core::ports::Place;
use std::{io, path::PathBuf};

struct OnFile(PathBuf);

impl Harness for OnFile {
    type Store = Small;
    async fn open(&self) -> Result<Small, String> {
        Small::open(&self.0).map_err(|e| e.to_string())
    }
    async fn spoil(&self, place: &Place) -> Result<(), String> {
        spoil(&self.0, place).map_err(|e| e.to_string())
    }
}

/// A full disk.
struct Full;
impl io::Write for Full {
    fn write(&mut self, _: &[u8]) -> io::Result<usize> {
        Err(io::Error::other("full"))
    }
    fn flush(&mut self) -> io::Result<()> {
        Err(io::Error::other("full"))
    }
}

#[tokio::test]
async fn bell_and_trace_that_break() {
    let broken = tracing_subscriber::fmt().json().with_writer(|| Full);
    broken.init();
    let file = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("planning-bell.jsonl");
    let _ = std::fs::remove_file(&file);
    planning::bell_and_trace_that_break(&OnFile(file)).await;
}

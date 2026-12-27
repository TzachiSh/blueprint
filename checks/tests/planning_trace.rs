//! A trace that can't be written, in a program of its own: `tracing` keeps what it learned of the first subscriber.

mod on_file;

use blueprint_checks::planning;
use on_file::new;
use std::io;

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
    planning::bell_and_trace_that_break(&new("bell")).await;
}

//! The real program with the words of each command, and no Blueprint there: it takes them, and says that it isn't up.
//! What it says when one is up, scripts/outside.mjs looks at. Here one is made up only for what nothing brings about there.

use serde_json::{Value, json};
use std::{
    env, fs,
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Command, Output},
    thread,
};

/// Settings of its own, for a Blueprint at this address.
fn home(name: &str, address: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    fs::create_dir_all(home.join("keys")).unwrap();
    fs::write(
        home.join("config.toml"),
        format!("address = \"{address}\"\n"),
    )
    .unwrap();
    for name in ["owner", "page", "cli"] {
        fs::write(home.join("keys").join(name), "made-up").unwrap();
    }
    home
}

fn blueprint(home: &Path, words: &str) -> Output {
    Command::new(env!("CARGO_BIN_EXE_blueprint"))
        .args(words.split(' '))
        .current_dir(home)
        .env("BLUEPRINT_HOME", home)
        .env("CLAUDE_CODE_SESSION_ID", "w1")
        .output()
        .unwrap()
}

#[test]
fn it_takes_the_words_of_each_command() {
    // Nobody listens on this port.
    let home = home("words", "127.0.0.1:1");
    for words in [
        "guide",
        "list --project p",
        "list --project p --json",
        "list --project p --done",
        "list --project p --page_size 5 --page_token 1f",
        "list --project p {\"done\":true}",
        "read x --project p",
        "todo --project p",
        "todo --project p --wait 1 --mark m",
        "write x {\"rev\":0} --project p",
        "send x --rev 1 --project p",
        "take x --project p",
        "ask {\"do\":\"list\"}",
    ] {
        let run = blueprint(&home, words);
        let said = String::from_utf8_lossy(&run.stderr);
        assert_eq!(run.status.code(), Some(1), "blueprint {words}: {said}");
        assert!(said.contains("isn't up"), "blueprint {words}: {said}");
    }
}

/// One ask, and a list without a plan as its answer.
fn answers_with_none(up: &TcpListener) {
    let (mut on, _) = up.accept().unwrap();
    let mut from = BufReader::new(on.try_clone().unwrap());
    let mut size = 0;
    loop {
        let mut line = String::new();
        from.read_line(&mut line).unwrap();
        let line = line.trim().to_lowercase();
        if let Some(n) = line.strip_prefix("content-length:") {
            size = n.trim().parse().unwrap();
        }
        if line.is_empty() {
            break;
        }
    }
    let mut ask = vec![0; size];
    from.read_exact(&mut ask).unwrap();
    let ask: Value = serde_json::from_slice(&ask).unwrap();
    let answer = json!({ "v": ask["v"], "id": ask["id"], "ok": true, "result": [], "can": ["read"], "parts": {}, "waiting": 0 });
    let answer = answer.to_string();
    write!(
        on,
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
        answer.len()
    )
    .unwrap();
}

/// Plans can end between two pages. Then the later one has none, and that isn't the same as no plan at all.
#[test]
fn a_later_page_without_a_plan_says_so() {
    let up = TcpListener::bind("127.0.0.1:0").unwrap();
    let home = home("later-page", &up.local_addr().unwrap().to_string());
    for (words, says) in [
        ("list --project p", "There is no plan here. Those that are"),
        (
            "list --project p --done",
            "There is no plan here that is done or dropped.",
        ),
        ("list --project p --page_token 1f", "Nothing more is here."),
        (
            "list --project p --done --page_token 1f",
            "Nothing more is here.",
        ),
    ] {
        let up = up.try_clone().unwrap();
        thread::spawn(move || answers_with_none(&up));
        let run = blueprint(&home, words);
        let said = String::from_utf8_lossy(&run.stdout);
        assert!(said.starts_with(says), "blueprint {words}: {run:?}");
    }
}

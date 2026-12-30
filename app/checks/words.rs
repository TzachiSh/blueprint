//! The real program with the words of each command, and no Blueprint there: it takes them, and says that it isn't up.
//! What it says when one is up, scripts/outside.mjs looks at.

use std::{env, fs, path::Path, process::Command};

#[test]
fn it_takes_the_words_of_each_command() {
    let home = Path::new(env!("CARGO_TARGET_TMPDIR")).join("words");
    fs::create_dir_all(home.join("keys")).unwrap();
    // Nobody listens on this port.
    fs::write(home.join("config.toml"), "address = \"127.0.0.1:1\"\n").unwrap();
    for name in ["owner", "page", "cli"] {
        fs::write(home.join("keys").join(name), "made-up").unwrap();
    }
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
        let run = Command::new(env!("CARGO_BIN_EXE_blueprint"))
            .args(words.split(' '))
            .current_dir(&home)
            .env("BLUEPRINT_HOME", &home)
            .env("CLAUDE_CODE_SESSION_ID", "w1")
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&run.stderr);
        assert_eq!(run.status.code(), Some(1), "blueprint {words}: {said}");
        assert!(said.contains("isn't up"), "blueprint {words}: {said}");
    }
}

//! `blueprint add`: the owner says that Blueprint is used in a folder. The only command here that decides something,
//! so it asks a person, and never goes on without one.

use crate::{CLI_MAY, PAGE_MAY};
use blueprint_sdk::{
    Client, Failed,
    contract::{CLI, PAGE, asks::Project, code, seal},
};
use serde_json::{Value, json};
use std::{
    collections::BTreeSet,
    io::{IsTerminal, Write, stdin, stdout},
    path::Path,
};

/// The folder that somebody stands in.
pub struct Folder<'a> {
    pub path: &'a Path,
    /// Its project, when the settings have it already.
    pub project: Option<&'a str>,
    /// The names that the settings have.
    pub taken: BTreeSet<&'a str>,
    pub settings: &'a Path,
}

/// This stops a mistake, and not an agent that tries to get round it.
pub fn at_a_terminal(claude_code: bool) -> anyhow::Result<()> {
    anyhow::ensure!(
        !claude_code,
        "Only the owner does this, and Claude Code started it. Ask them to run it in a terminal of their own"
    );
    anyhow::ensure!(
        stdin().is_terminal() && stdout().is_terminal(),
        "Only the owner does this, and it asks them at a terminal. There is none here"
    );
    Ok(())
}

/// First the settings, then the grants: when it breaks between them, the same command goes on.
/// `true` when the page and the CLI may work in the folder now.
pub async fn add(
    owner: &Client,
    folder: &Folder<'_>,
    page: &str,
    cli: &str,
    save: impl FnOnce(&str) -> anyhow::Result<()>,
) -> anyhow::Result<bool> {
    let known = owner.ask(json!({ "do": "list" })).await?;
    if known["ok"] != true {
        println!("{}", serde_json::to_string_pretty(&known["why"])?);
        // Any other error is none of the key, and what helps stands in it.
        anyhow::ensure!(
            !code!("key_unknown").is_in(&known),
            "Blueprint doesn't know the owner's key. `blueprint up --new-owner-key` makes a new one"
        );
        anyhow::bail!("Nothing was changed");
    }
    println!("The folder is {}", folder.path.display());
    let name = match folder.project {
        Some(name) => {
            println!(
                "It is the project {name:?} already. Its page and its CLI can be let in again."
            );
            name.to_owned()
        }
        None => new_name(folder, &known["projects"])?,
    };
    println!("The page may {} in it.", may(PAGE_MAY));
    println!(
        "The CLI, which your agents use, may {} in it.",
        may(CLI_MAY)
    );
    if !matches!(answer("Is that right? [y/N] ")?.as_str(), "y" | "Y" | "yes") {
        println!("Nothing was changed.");
        return Ok(false);
    }
    if folder.project.is_none() {
        save(&name)?;
    }
    for (to, can, key) in [(PAGE, PAGE_MAY, page), (CLI, CLI_MAY, cli)] {
        let args = json!({ "to": to, "can": can, "key": seal(key) });
        let given = owner
            .ask(json!({ "do": "grant", "project": name, "args": args }))
            .await;
        let given = match given {
            // Letting in twice is the same as once, and `add` takes no id.
            Err(Failed::Lost(_) | Failed::Silent(..)) => anyhow::bail!(
                "There was no answer whether {to} was let in. Run `blueprint add` here again"
            ),
            given => given?,
        };
        if given["ok"] != true {
            println!("{}", serde_json::to_string_pretty(&given["why"])?);
            anyhow::ensure!(
                !code!("maybe_saved").is_in(&given),
                "Nobody knows whether {to} was let in. Run `blueprint add` here again"
            );
            anyhow::bail!("{to} wasn't let in. Run `blueprint add` here again");
        }
    }
    println!("{name:?} is a project now. Its page: {}", owner.address());
    Ok(true)
}

fn may(can: &[impl ToString]) -> String {
    let can: Vec<String> = can.iter().map(ToString::to_string).collect();
    can.join(", ")
}

/// The name of the folder, or another one when it is taken or the owner wants that.
fn new_name(folder: &Folder, projects: &Value) -> anyhow::Result<String> {
    let own = folder.path.file_name().and_then(|name| name.to_str());
    let taken = |name: &str| folder.taken.contains(name) || !projects[name].is_null();
    let wrong = |name: &str| -> Option<String> {
        if name.parse::<Project>().is_err() || name.chars().any(char::is_control) {
            return Some("A name has 1 to 100 characters.".into());
        }
        taken(name).then(|| {
            format!(
                "There is a project {name:?} already. Say another name. If this is a second folder of the same one, \
                 leave with Ctrl-C and add a [[project]] with both to {}",
                folder.settings.display()
            )
        })
    };
    let own = own.filter(|name| {
        let wrong = wrong(name);
        if let Some(wrong) = &wrong {
            println!("{wrong}");
        }
        wrong.is_none()
    });
    loop {
        let said = match own {
            Some(own) => answer(&format!("The name of the project [{own}]: "))?,
            None => answer("The name of the project: ")?,
        };
        let name = match own {
            Some(own) if said.is_empty() => own.to_owned(),
            _ => said,
        };
        match wrong(&name) {
            Some(wrong) => println!("{wrong}"),
            None => return Ok(name),
        }
    }
}

fn answer(question: &str) -> anyhow::Result<String> {
    print!("{question}");
    stdout().flush()?;
    let mut line = String::new();
    anyhow::ensure!(
        stdin().read_line(&mut line)? > 0,
        "Nobody answered. Nothing was changed"
    );
    Ok(line.trim().to_owned())
}

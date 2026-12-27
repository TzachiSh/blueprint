//! The keys, each in a file that only the owner's account can read, and the file that brings the page its key.
//! In: the folder of the settings. Out: a key by its name. No key is ever printed, or in an address.
//! Check: scripts/up.sh

use anyhow::Context;
use std::{
    fs::{self, DirBuilder, File, Permissions},
    io::{ErrorKind, Write},
    os::unix::{
        fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt},
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
};

/// Whose key it is. The page and the CLI are also the names of their connections.
#[derive(Clone, Copy)]
pub enum Whose {
    Owner,
    Page,
    Cli,
}

impl Whose {
    fn file(self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::Page => blueprint_contract::PAGE,
            Self::Cli => blueprint_contract::CLI,
        }
    }
}

pub struct Keys {
    home: PathBuf,
}

impl Keys {
    pub fn new(home: &Path) -> Self {
        Self { home: home.into() }
    }

    fn path(&self, whose: Whose) -> PathBuf {
        self.home.join("keys").join(whose.file())
    }

    /// Nothing when there is no such file, or nothing in it.
    pub fn read(&self, whose: Whose) -> anyhow::Result<Option<String>> {
        let path = self.path(whose);
        match fs::read_to_string(&path) {
            Ok(key) => Ok(Some(key.trim().to_owned()).filter(|key| !key.is_empty())),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e).with_context(|| path.display().to_string()),
        }
    }

    /// For whoever needs it now.
    pub fn need(&self, whose: Whose) -> anyhow::Result<String> {
        let missing = || {
            let path = self.path(whose);
            match whose {
                Whose::Owner => format!(
                    "{} isn't there. `blueprint up --new-owner-key` makes a new one",
                    path.display()
                ),
                _ => format!("{} isn't there. `blueprint up` makes it", path.display()),
            }
        };
        self.read(whose)?.with_context(missing)
    }

    /// Before the start: the folder, and the keys of the page and the CLI where there are none.
    /// The owner's key is made by the core, and `write` keeps it.
    pub fn make(&self) -> anyhow::Result<()> {
        let folder = self.home.join("keys");
        let made = DirBuilder::new().mode(0o700).create(&folder);
        if let Err(e) = made
            && e.kind() != ErrorKind::AlreadyExists
        {
            return Err(e).with_context(|| folder.display().to_string());
        }
        close(&folder, 0o700)?;
        for whose in [Whose::Page, Whose::Cli] {
            if self.read(whose)?.is_none() {
                self.write(whose, &random()?)?;
            }
        }
        for whose in [Whose::Owner, Whose::Page, Whose::Cli] {
            if self.path(whose).exists() {
                close(&self.path(whose), 0o600)?;
            }
        }
        Ok(())
    }

    pub fn write(&self, whose: Whose, key: &str) -> anyhow::Result<()> {
        write(&self.path(whose), &format!("{key}\n"))
    }

    /// A file that sends the browser on to the page. The code stands after the `#`, so it isn't sent to anybody.
    pub fn door(&self, address: &str, code: &str) -> anyhow::Result<PathBuf> {
        let path = self.home.join("open.html");
        let html = format!(
            "<!doctype html><meta charset=\"utf-8\"><title>Blueprint</title>\n\
             <script>location.replace(\"{address}/#code={code}\")</script>\n"
        );
        write(&path, &html)?;
        Ok(path)
    }
}

/// Random, and nobody guesses it.
pub fn random() -> anyhow::Result<String> {
    let mut made = [0u8; 16];
    getrandom::fill(&mut made)
        .map_err(|_| anyhow::anyhow!("this computer gives no random numbers"))?;
    Ok(made.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Whole or not at all, and at no time can anybody else read it.
fn write(path: &Path, text: &str) -> anyhow::Result<()> {
    let written = || -> std::io::Result<()> {
        let beside = path.with_extension("new");
        match fs::remove_file(&beside) {
            Err(e) if e.kind() != ErrorKind::NotFound => return Err(e),
            _ => {}
        }
        let mut file = File::options()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&beside)?;
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        fs::rename(&beside, path)
    };
    written().with_context(|| path.display().to_string())
}

/// Takes from everybody else what they could do with it, and says so.
fn close(path: &Path, mode: u32) -> anyhow::Result<()> {
    let now = fs::metadata(path)?.permissions().mode();
    if now & 0o077 != 0 {
        fs::set_permissions(path, Permissions::from_mode(mode))?;
        println!(
            "Other accounts of this computer could read {}. Now they can't",
            path.display()
        );
    }
    Ok(())
}

/// Opens a file in the browser. Only its path goes into the list of programs. Whether a browser came, nobody knows.
pub fn open(file: &Path) {
    // Under WSL the browser is one of Windows, which needs its own way to write the path.
    let windows = Command::new("wslpath").arg("-w").arg(file).output();
    let mut browser = match windows {
        Ok(path) if path.status.success() => {
            let mut explorer = Command::new("explorer.exe");
            explorer.arg(String::from_utf8_lossy(&path.stdout).trim());
            explorer
        }
        _ => {
            let mut open = Command::new(if cfg!(target_os = "macos") {
                "open"
            } else {
                "xdg-open"
            });
            open.arg(file);
            open
        }
    };
    browser
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    // In a group of its own, so Ctrl-C here doesn't close it.
    if let Ok(mut started) = browser.process_group(0).spawn() {
        thread::spawn(move || started.wait());
    }
}

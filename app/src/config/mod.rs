//! Every setting, once. Nobody else reads the environment or the settings file.
//! In: one file for each person, ~/.blueprint/config.toml, and never one from the folder that somebody stands in.
//! Also the window's name from Claude Code, and the folder that somebody stands in, to find its project.
//! Out: the settings, which main hands to each part.
//! Check: scripts/rules.sh

use anyhow::Context;
use percent_encoding::percent_decode_str;
use serde::{
    Deserialize, Deserializer,
    de::{self, DeserializeSeed, IgnoredAny, MapAccess, Visitor},
};
use serde_json::json;
use std::{
    env, fmt,
    fs::{self, File},
    io::{ErrorKind, Write},
    net::SocketAddr,
    os::unix::fs::{MetadataExt, OpenOptionsExt, fchown},
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Config {
    /// Where the server listens. Only on this computer.
    pub address: SocketAddr,
    pub store: String,
    pub events: String,
    /// Where the page hears the bell.
    pub bell: String,
    /// The folder of the built page.
    pub page: PathBuf,
    /// One file on this computer. Nothing is sent anywhere.
    pub telemetry: PathBuf,
    /// Which folder is which project. `blueprint add` puts them here.
    pub project: Vec<Project>,
    /// What is tried with and without.
    pub parts: Parts,
    /// The key stood here once. Now the keys are in files.
    key: Option<IgnoredAny>,
    /// The folder of all this. The keys are in `keys` under it.
    #[serde(skip)]
    pub home: PathBuf,
    #[serde(skip)]
    pub window: String,
    /// Claude Code started this, so nobody sits at the terminal.
    #[serde(skip)]
    pub claude_code: bool,
    /// Where somebody stands.
    #[serde(skip)]
    pub folder: PathBuf,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Project {
    pub name: String,
    pub folder: PathBuf,
}

/// The table of docs/architecture.md, "Parts to try". The contract names them, and the core has the defaults.
#[derive(Default)]
pub struct Parts(blueprint_core::Parts, PathBuf);

/// A file with another guide. Empty: the one of the contract.
const GUIDE: &str = "guide";

impl<'de> Deserialize<'de> for Parts {
    fn deserialize<D: Deserializer<'de>>(file: D) -> Result<Self, D::Error> {
        file.deserialize_map(OfFile)
    }
}

struct OfFile;

impl<'de> Visitor<'de> for OfFile {
    type Value = Parts;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a table")
    }

    /// What the file says. The rest is as the core has it.
    fn visit_map<A: MapAccess<'de>>(self, mut said: A) -> Result<Parts, A::Error> {
        let mut parts = blueprint_core::Parts::default();
        let mut guide = PathBuf::new();
        let mut on = json!(parts.on);
        while let Some(name) = said.next_key::<String>()? {
            said.next_value_seed(Part(|value: toml::Value| {
                let wrong = |e: toml::de::Error| format!("parts.{name}: {}", e.message());
                if name == GUIDE {
                    // It would pass for a text.
                    if value.is_datetime() {
                        return Err(format!("parts.{name}: a date, and no path in quotes"));
                    }
                    guide = value.try_into().map_err(wrong)?;
                } else if let Some(part) = on.get_mut(&name) {
                    *part = json!(value.try_into::<bool>().map_err(wrong)?);
                } else {
                    let all = on.as_object().into_iter().flat_map(|all| all.keys());
                    let all: Vec<&str> = all.map(String::as_str).chain([GUIDE]).collect();
                    let all = all.join(", ");
                    return Err(format!("parts.{name} isn't a setting. There are {all}"));
                }
                Ok(())
            }))?;
        }
        parts.on = serde_json::from_value(on).map_err(de::Error::custom)?;
        Ok(Parts(parts, guide))
    }
}

/// One line under `parts`. What is wrong with it is told while toml still knows where it stands.
struct Part<F>(F);

impl<'de, F: FnOnce(toml::Value) -> Result<(), String>> DeserializeSeed<'de> for Part<F> {
    type Value = ();
    fn deserialize<D: Deserializer<'de>>(self, value: D) -> Result<(), D::Error> {
        (self.0)(toml::Value::deserialize(value)?).map_err(de::Error::custom)
    }
}

const FILE: &str = "config.toml";

/// The first digits of the ports. scripts/rules.sh holds it to the other files that say it.
const PORTS: u16 = 478;

impl Default for Config {
    fn default() -> Self {
        Self {
            address: ([127, 0, 0, 1], PORTS * 10).into(),
            store: String::new(),
            events: String::new(),
            bell: format!("ws://page:local@127.0.0.1:{PORTS}3"),
            page: "app/page/dist".into(),
            telemetry: PathBuf::new(),
            project: Vec::new(),
            parts: Parts::default(),
            key: None,
            home: PathBuf::new(),
            window: String::new(),
            claude_code: false,
            folder: PathBuf::new(),
        }
    }
}

impl Config {
    pub fn path(&self) -> PathBuf {
        self.home.join(FILE)
    }

    /// The project of the folder that somebody stands in, or of the nearest one above it.
    pub fn project_here(&self) -> Option<&Project> {
        let here = |project: &&Project| self.folder.starts_with(real(&project.folder));
        let all = self.project.iter().filter(here);
        all.max_by_key(|project| real(&project.folder).components().count())
    }

    /// The project of exactly this folder.
    pub fn project_of_folder(&self) -> Option<&Project> {
        let here = self.project_here()?;
        (real(&here.folder) == self.folder).then_some(here)
    }

    /// Puts the folder that somebody stands in into the settings. The rest of the file stays as it is.
    pub fn add_project(&self, name: &str) -> anyhow::Result<()> {
        let folder = self.folder.to_str();
        let folder = folder.context("the name of this folder isn't text")?;
        let [name, folder] = [name, folder].map(|text| toml::Value::String(text.into()));
        let block = format!("\n[[project]]\nname = {name}\nfolder = {folder}\n");
        let path = self.path();
        change(&path, |text| {
            // At the end of the file this is right whatever stands above it. So look before writing.
            let text = format!("{text}{block}");
            parse(&path, &text).context("the settings would be wrong with it")?;
            Ok(text)
        })
    }
}

/// Puts another text in the place of the settings. Whoever reads them gets the old one or the new one, whole: it is
/// written beside them and takes their name. One at a time, so that nobody writes over what another just put in.
fn change(path: &Path, new: impl FnOnce(&str) -> anyhow::Result<String>) -> anyhow::Result<()> {
    // The file may be a link to where the owner keeps it, and stays one.
    let path = fs::canonicalize(path)?;
    let folder = path.parent().context("the settings are in no folder")?;
    let folder = File::open(folder)?;
    // It ends with this program, however that ends, and leaves no file behind.
    folder.lock()?;
    // Opened to write, though nothing is written here: what the owner closed to that isn't changed.
    let old = File::options().read(true).write(true).open(&path)?;
    let text = new(&std::io::read_to_string(&old)?)?;
    let mut beside = path.clone().into_os_string();
    beside.push(".blueprint-new");
    let written = || -> std::io::Result<()> {
        // One that is there is from an add that was cut off.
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
        let (was, is) = (old.metadata()?, file.metadata()?);
        if (was.uid(), was.gid()) != (is.uid(), is.gid()) {
            fchown(&file, Some(was.uid()), Some(was.gid()))?;
        }
        file.set_permissions(was.permissions())?;
        file.sync_all()?;
        fs::rename(&beside, &path)?;
        folder.sync_all()
    };
    written().with_context(|| path.display().to_string())
}

/// What is wrong, and on which line.
/// Never the line itself: a password may stand in it, and an agent may read this.
fn parse(path: &Path, text: &str) -> anyhow::Result<Config> {
    toml::from_str(text).map_err(|e| {
        let before = e.span().and_then(|at| text.get(..at.start));
        let line = before.map_or(1, |before| before.matches('\n').count() + 1);
        // Some messages repeat what somebody typed, in quotes of either kind. What was expected is ours.
        let (typed, ours) = match e.message().rfind(", expected") {
            Some(at) => e.message().split_at(at),
            None => (e.message(), ""),
        };
        // A part is on or off, so a number or a name there is no secret, and it helps to see it.
        let quotes: &[char] = if typed.starts_with("parts.") {
            &['"']
        } else {
            &['"', '`']
        };
        let says = match (typed.find(quotes), typed.rfind(quotes)) {
            (Some(from), Some(to)) if !typed.starts_with("missing field") => {
                format!("{}…{}", &typed[..from], &typed[to + 1..])
            }
            _ => typed.to_owned(),
        };
        anyhow::anyhow!("{}, line {line}: {says}{ours}", path.display())
    })
}

/// The password in an address such as `mysql://user:password@host/name`, as it stands there and as it is meant.
pub fn passwords(address: &str) -> Vec<String> {
    let at = address.split_once("://").map_or(address, |(_, at)| at);
    let user = at.rsplit_once('@').map(|(user, _)| user);
    let Some((_, password)) = user.and_then(|user| user.split_once(':')) else {
        return Vec::new();
    };
    let meant = percent_decode_str(password).decode_utf8_lossy();
    vec![password.into(), meant.into()]
}

/// Without links, where it is there.
fn real(folder: &Path) -> PathBuf {
    fs::canonicalize(folder).unwrap_or_else(|_| folder.into())
}

impl Parts {
    pub fn load(self) -> anyhow::Result<blueprint_core::Parts> {
        let Self(mut parts, guide) = self;
        if !guide.as_os_str().is_empty() {
            parts.guide = fs::read_to_string(&guide)
                .with_context(|| format!("parts.guide: {}", guide.display()))?;
        }
        Ok(parts)
    }
}

pub fn read() -> anyhow::Result<Config> {
    let home = match env::var_os("BLUEPRINT_HOME") {
        Some(home) => home.into(),
        None => env::home_dir()
            .context("no home folder")?
            .join(".blueprint"),
    };
    let path = home.join(FILE);
    let text = fs::read_to_string(&path)
        .with_context(|| format!("{} isn't there. Run scripts/setup.sh", path.display()))?;
    let mut config = parse(&path, &text)?;
    anyhow::ensure!(
        config.key.is_none(),
        "{}: take the line `key` out. The keys are in {} now, and `blueprint up` makes them",
        path.display(),
        home.join("keys").display()
    );
    anyhow::ensure!(
        config.address.ip().is_loopback(),
        "address: only this computer"
    );
    if config.telemetry.as_os_str().is_empty() {
        config.telemetry = home.join("telemetry.jsonl");
    }
    config.window = env::var("CLAUDE_CODE_SESSION_ID").unwrap_or_default();
    config.claude_code = !config.window.is_empty() || env::var_os("CLAUDECODE").is_some();
    config.folder = env::current_dir().unwrap_or_default();
    config.home = home;
    Ok(config)
}

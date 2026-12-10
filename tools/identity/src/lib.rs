//! Create and manage Polycentric identities.

mod event;
mod identity;
pub mod key;
mod polycentric;
pub mod store;

use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Error, Result};

pub use key::{KeyKind, KeyPair};
pub use store::{AddedKey, ChainEntry, ExportedEvent, IdentityStore};

/// Directory name, under the user's home, where the keystore lives.
pub const DIR_NAME: &str = ".polycentric";

/// Default storage directory: `~/.polycentric`.
pub fn default_dir() -> Result<PathBuf> {
    let home =
        std::env::home_dir().ok_or_else(|| Error::msg("unable to determine home directory"))?;
    Ok(home.join(DIR_NAME))
}

/// Directory, under the storage directory, holding the identities by name.
pub const IDENTITIES_DIR: &str = "identities";

/// Name of the identity used when none is given.
pub const DEFAULT_IDENTITY: &str = "default";

/// Where the identity called `name` is stored under the storage directory
/// `dir`: `<dir>/identities/<name>`.
pub fn identity_dir(dir: &Path, name: &str) -> Result<PathBuf> {
    let valid = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
    if name.is_empty() || !name.chars().all(valid) {
        bail!("invalid identity name {name:?}: use letters, digits, '-' and '_'");
    }
    Ok(dir.join(IDENTITIES_DIR).join(name))
}

/// Open the identity called `name` under the storage directory `dir`.
pub fn open_identity(dir: &Path, name: &str) -> Result<IdentityStore> {
    migrate(dir)?;
    IdentityStore::open(&identity_dir(dir, name)?)
}

/// Earlier versions kept a single identity directly in the storage
/// directory. Move one found there to where the default identity lives.
fn migrate(dir: &Path) -> Result<()> {
    if !dir.join("identity").is_file() {
        return Ok(());
    }
    let default = identity_dir(dir, DEFAULT_IDENTITY)?;
    if default.exists() {
        bail!(
            "{} holds an identity in the old layout, and {} exists already",
            dir.display(),
            default.display()
        );
    }
    // The identity file goes last: it is what marks the old layout.
    drop(IdentityStore::open(&default)?);
    for entry in ["keys", "events", "identity"] {
        let from = dir.join(entry);
        if from.exists() {
            std::fs::rename(&from, default.join(entry))
                .with_context(|| format!("moving {} to {}", from.display(), default.display()))?;
        }
    }
    Ok(())
}

/// Names of the identities stored under `dir`, sorted.
pub fn identity_names(dir: &Path) -> Result<Vec<String>> {
    migrate(dir)?;
    let identities = dir.join(IDENTITIES_DIR);
    if !identities.exists() {
        return Ok(vec![]);
    }
    let mut names = Vec::new();
    for entry in std::fs::read_dir(&identities)
        .with_context(|| format!("reading {}", identities.display()))?
    {
        let entry = entry?;
        if IdentityStore::open(&entry.path())?.is_initialized() {
            names.push(entry.file_name().to_string_lossy().into_owned());
        }
    }
    names.sort();
    Ok(names)
}

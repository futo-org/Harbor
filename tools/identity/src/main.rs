use std::path::PathBuf;

use anyhow::Result;
use clap::{Parser, Subcommand};
use polycentric_identity::{
    default_dir, identity_dir, identity_names, open_identity, KeyKind, DEFAULT_IDENTITY,
};

#[derive(Parser)]
#[command(
    name = "polycentric-identity",
    about = "Create and manage Polycentric identities (rotation + signing keys)"
)]
struct Cli {
    /// Storage directory (default: ~/.polycentric)
    #[arg(long, global = true, value_name = "DIR")]
    dir: Option<PathBuf>,
    /// Name of the identity to use
    #[arg(long, short, global = true, value_name = "NAME", default_value = DEFAULT_IDENTITY)]
    identity: String,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Create a new identity (generates the primary rotation key)
    Create,
    /// List the identities in the storage directory
    List,
    /// Generate a rotation key and append an identity event adding it
    AddRotationKey,
    /// Generate a signing key and append an identity event adding it
    AddSigningKey,
    /// Revoke a key by its public-key hex (appends a revocation event)
    Revoke {
        /// Public key (hex) of the key to revoke
        public_key: String,
    },
    /// Set the profile display name (appends a profile event; `publish` uploads it)
    SetName {
        /// The display name to publish on the profile
        name: String,
    },
    /// Publish the identity event chain and profile to a Polycentric server
    Publish {
        /// Server URL (e.g. https://srv1.polycentric.io)
        server: String,
    },
    /// Print the signed events (identity + profile), for a server to read
    /// its identity from
    ExportEvents,
    /// Print a private key as hex (defaults to the genesis/primary key)
    PrivateKey {
        /// Public key (hex) whose private key to print; omit for the genesis key
        public_key: Option<String>,
    },
    /// Print the identity, current key set, and event chain
    Show,
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let dir = match cli.dir {
        Some(dir) => dir,
        None => default_dir()?,
    };
    if matches!(cli.command, Command::List) {
        return list(&dir);
    }
    let mut store = open_identity(&dir, &cli.identity)?;
    let dir = identity_dir(&dir, &cli.identity)?;

    match cli.command {
        Command::Create => {
            let identity = store.create_identity()?;
            println!("Created identity {identity}");
            println!("Stored in {}", dir.display());
        }
        Command::List => unreachable!("handled above"),
        Command::AddRotationKey => {
            let key = store.add_key(KeyKind::Rotation)?;
            println!("Added rotation key {}", key.public_hex());
        }
        Command::AddSigningKey => {
            let key = store.add_key(KeyKind::Signing)?;
            println!("Added signing key {}", key.public_hex());
        }
        Command::Revoke { public_key } => {
            let kind = store.revoke_key(&public_key)?;
            let label = match kind {
                KeyKind::Rotation => "rotation",
                KeyKind::Signing => "signing",
            };
            println!("Revoked {label} key {public_key}");
        }
        Command::SetName { name } => {
            let sequence = store.set_profile_name(&name)?;
            println!("Set profile name to {name:?} (profile event #{sequence})");
            println!("Run `publish <server>` to upload it");
        }
        Command::Publish { server } => {
            let count = store.publish(&server)?;
            println!("Published {count} events to {server}");
        }
        Command::ExportEvents => print!("{}", store.encoded_events()?),
        Command::PrivateKey { public_key } => {
            let private = store.private_key(public_key.as_deref())?;
            println!("{}", hex::encode(private));
        }
        Command::Show => {
            println!("Identity: {}", store.identity()?);
            if let Some(name) = store.profile()?.and_then(|p| p.name) {
                println!("Profile name: {name}");
            }
            let doc = store.current_doc()?;
            println!("Rotation keys ({}):", doc.rotation_keys.len());
            for key in &doc.rotation_keys {
                println!("  {}", hex::encode(&key.key));
            }
            println!("Signing keys ({}):", doc.signing_keys.len());
            for key in &doc.signing_keys {
                println!("  {}", hex::encode(&key.key));
            }
            let chain = store.chain()?;
            println!("Identity events ({}):", chain.len());
            for entry in &chain {
                let revoked = entry.doc.revocation_bounds.len();
                let note = if revoked > 0 {
                    format!(" ({revoked} revocation(s))")
                } else {
                    String::new()
                };
                println!(
                    "  #{} signed by {}{}",
                    entry.sequence,
                    hex::encode(&entry.signer),
                    note
                );
            }
        }
    }
    Ok(())
}

/// Print the name and identity string of every identity under `dir`.
fn list(dir: &std::path::Path) -> Result<()> {
    for name in identity_names(dir)? {
        println!("{name}\t{}", open_identity(dir, &name)?.identity()?);
    }
    Ok(())
}

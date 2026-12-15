//! Per-launch secret for the local MCP WebSocket bridges (ports 9710 and 9711).
//!
//! `ws-bridge.js` receives the token through its environment and rejects every
//! client that does not send it. The Tolaria window asks for it through a
//! command; external stdio MCP servers read it from a file in Tolaria's config
//! folder that only the current user can read.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::OnceLock;

/// Environment variable that hands the token to `ws-bridge.js`.
pub const BRIDGE_TOKEN_ENV: &str = "TOLARIA_BRIDGE_TOKEN";
/// File in the app config folder that `mcp-server/bridge-auth.js` reads.
pub const BRIDGE_TOKEN_FILE_NAME: &str = "mcp-bridge-token";

/// The token for this app launch, created on first use.
pub fn bridge_token() -> &'static str {
    static TOKEN: OnceLock<String> = OnceLock::new();
    TOKEN.get_or_init(generate_bridge_token)
}

fn generate_bridge_token() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// Writes this launch's token where external stdio MCP servers look for it.
pub fn publish_bridge_token() -> Result<(), String> {
    let path = crate::settings::preferred_app_config_path(BRIDGE_TOKEN_FILE_NAME)?;
    write_private_file(&path, bridge_token())
        .map_err(|error| format!("Failed to write MCP bridge token: {error}"))
}

fn write_private_file(path: &Path, contents: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let staging = path.with_extension(format!("{}.tmp", std::process::id()));
    let _ = fs::remove_file(&staging);
    let mut file = private_file_options().open(&staging)?;
    file.write_all(contents.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(&staging, path)
}

#[cfg(unix)]
fn private_file_options() -> OpenOptions {
    use std::os::unix::fs::OpenOptionsExt;

    let mut options = OpenOptions::new();
    options.write(true).create_new(true).mode(0o600);
    options
}

#[cfg(not(unix))]
fn private_file_options() -> OpenOptions {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    options
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_long_random_hex_and_stable_for_the_launch() {
        let token = bridge_token();
        assert_eq!(token.len(), 64);
        assert!(token.chars().all(|ch| ch.is_ascii_hexdigit()));
        assert_eq!(bridge_token(), token);
        assert_ne!(generate_bridge_token(), generate_bridge_token());
    }

    #[test]
    fn token_file_replaces_the_previous_launch_token() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp
            .path()
            .join("com.tolaria.app")
            .join(BRIDGE_TOKEN_FILE_NAME);

        write_private_file(&path, "old-launch").unwrap();
        write_private_file(&path, "new-launch").unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "new-launch");
        let leftovers = fs::read_dir(path.parent().unwrap()).unwrap().count();
        assert_eq!(leftovers, 1, "only the token file should remain");
    }

    #[cfg(unix)]
    #[test]
    fn token_file_is_readable_only_by_the_current_user() {
        use std::os::unix::fs::PermissionsExt;

        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join(BRIDGE_TOKEN_FILE_NAME);
        write_private_file(&path, "secret").unwrap();

        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}

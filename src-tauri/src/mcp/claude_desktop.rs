//! Claude Desktop integration through an MCP Bundle (`.mcpb`).
//!
//! Claude Desktop does not read `~/.claude.json`. It installs local MCP
//! servers as "desktop extensions": a zip archive holding a `manifest.json`.
//! Tolaria generates that archive in memory and hands it to the OS, which
//! opens it with Claude Desktop (the registered `.mcpb` handler). Claude
//! Desktop then shows its own install confirmation. Once installed, the
//! extension serves normal Claude conversations and Cowork tasks launched
//! from Claude Desktop.
//!
//! The bundle is a thin pointer: its `entry_point` is the absolute path of the
//! `index.js` shipped inside the Tolaria app, and Claude Desktop runs it with
//! its own built-in Node.js. The server therefore follows Tolaria updates
//! without reinstalling the extension and needs no Node.js on the machine.

use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::{mcp_server_dir, paths, subprocess};

/// Never change `AUTHOR_NAME` or `EXTENSION_NAME` once shipped: Claude Desktop
/// derives the local extension id (`local.mcpb.<author>.<name>`) from them.
const AUTHOR_NAME: &str = "Tolaria";
const EXTENSION_NAME: &str = "tolaria";
const EXTENSION_ID: &str = "local.mcpb.tolaria.tolaria";
/// Bump when the manifest shape changes so Claude Desktop treats it as an update.
const BUNDLE_VERSION: &str = "1.0.0";
const BUNDLE_FILE_NAME: &str = "tolaria.mcpb";
const ICON_FILE_NAME: &str = "icon.png";
const ICON_BYTES: &[u8] = include_bytes!("../../icons/256x256.png");

/// Whether Tolaria's extension is installed in Claude Desktop.
#[derive(Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ClaudeDesktopStatus {
    /// Claude Desktop does not exist on this platform (Linux, mobile).
    Unsupported,
    /// Claude Desktop has never run on this machine (no settings folder).
    DesktopMissing,
    NotInstalled,
    Installed,
    /// Installed, but switched off in Claude Desktop's Extensions settings.
    Disabled,
}

/// Folder where Claude Desktop keeps extension state, when the platform has one.
fn claude_desktop_data_dir() -> Option<PathBuf> {
    if !cfg!(any(target_os = "macos", target_os = "windows")) {
        return None;
    }
    dirs::config_dir().map(|dir| dir.join("Claude"))
}

pub(super) fn build_manifest(index_js: &str) -> serde_json::Value {
    serde_json::json!({
        "manifest_version": "0.3",
        "name": EXTENSION_NAME,
        "display_name": "Tolaria",
        "version": BUNDLE_VERSION,
        "description": "Read, search and edit your Tolaria vaults from Claude.",
        "long_description": "Connects Claude to your local Tolaria vaults: search and read notes, create, update and append to notes, and open notes in the Tolaria app. The server runs on this computer, starts with Claude Desktop, and reads the vaults registered in Tolaria. Tolaria must be installed.",
        "author": { "name": AUTHOR_NAME },
        "icon": ICON_FILE_NAME,
        "server": {
            "type": "node",
            "entry_point": index_js,
            "mcp_config": {
                "command": "node",
                "args": [index_js],
                "env": { "WS_UI_PORT": "9711" }
            }
        },
        "tools_generated": true,
        "compatibility": { "platforms": ["darwin", "win32"] }
    })
}

/// Build the `.mcpb` archive (a zip with `manifest.json` and an icon).
pub(super) fn build_bundle(index_js: &str, icon: &[u8]) -> Result<Vec<u8>, String> {
    let manifest = serde_json::to_vec_pretty(&build_manifest(index_js))
        .map_err(|e| format!("Failed to serialize manifest: {e}"))?;
    let options =
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, bytes) in [
        ("manifest.json", manifest.as_slice()),
        (ICON_FILE_NAME, icon),
    ] {
        writer
            .start_file(name, options)
            .and_then(|()| writer.write_all(bytes).map_err(Into::into))
            .map_err(|e| format!("Failed to write {name} to bundle: {e}"))?;
    }
    let cursor = writer
        .finish()
        .map_err(|e| format!("Failed to finish bundle: {e}"))?;
    Ok(cursor.into_inner())
}

/// Per-user cache folder owned by Tolaria, never the shared temp directory:
/// another local process must not be able to swap the bundle Claude Desktop is
/// about to install.
fn bundle_output_path() -> Result<PathBuf, String> {
    let cache = dirs::cache_dir().ok_or("Cannot locate the user cache folder")?;
    Ok(cache
        .join("tolaria")
        .join("claude-desktop")
        .join(BUNDLE_FILE_NAME))
}

fn create_private_dir(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| format!("Cannot restrict {}: {e}", dir.display()))?;
    }
    Ok(())
}

/// Write through a randomly named, exclusively created file (0600 on Unix),
/// then rename it over the destination. The rename replaces the previous
/// bundle atomically and never follows a symlink planted at `path`.
fn write_bundle(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid bundle path {}", path.display()))?;
    create_private_dir(parent)?;
    let mut file = tempfile::Builder::new()
        .prefix("tolaria-")
        .suffix(".mcpb.tmp")
        .tempfile_in(parent)
        .map_err(|e| format!("Cannot create a bundle file in {}: {e}", parent.display()))?;
    file.write_all(bytes)
        .map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
    file.persist(path)
        .map_err(|e| format!("Cannot write {}: {}", path.display(), e.error))?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn open_with_os(path: &Path) -> Result<(), String> {
    let status = subprocess::command("open")
        .arg(path)
        .status()
        .map_err(|e| format!("Failed to launch open: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err("No application could open the Tolaria bundle. Is Claude Desktop installed?".into())
    }
}

#[cfg(target_os = "windows")]
fn open_with_os(path: &Path) -> Result<(), String> {
    // explorer.exe reports exit code 1 even on success, so only spawn errors count.
    subprocess::command("explorer")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to open the Tolaria bundle: {e}"))
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn open_with_os(_path: &Path) -> Result<(), String> {
    Err("Claude Desktop is not available on this platform".into())
}

/// Generate the bundle and open it with Claude Desktop, which asks the user to confirm.
pub fn install_claude_desktop_extension() -> Result<String, String> {
    if claude_desktop_data_dir().is_none() {
        return Err("Claude Desktop is not available on this platform".into());
    }
    let index_js = paths::client_script_path(&mcp_server_dir()?.join("index.js"));
    let bytes = build_bundle(&index_js, ICON_BYTES)?;
    let path = bundle_output_path()?;
    write_bundle(&path, &bytes)?;
    open_with_os(&path)?;
    Ok("opened".into())
}

/// Read Claude Desktop's extension state. The files are internal and have no
/// stability contract, so every read is tolerant and only feeds a status label.
pub(super) fn status_for_data_dir(data_dir: &Path) -> ClaudeDesktopStatus {
    if !data_dir.is_dir() {
        return ClaudeDesktopStatus::DesktopMissing;
    }
    if !extension_is_listed(&data_dir.join("extensions-installations.json")) {
        return ClaudeDesktopStatus::NotInstalled;
    }
    let settings = data_dir
        .join("Claude Extensions Settings")
        .join(format!("{EXTENSION_ID}.json"));
    if extension_is_disabled(&settings) {
        ClaudeDesktopStatus::Disabled
    } else {
        ClaudeDesktopStatus::Installed
    }
}

fn read_json(path: &Path) -> Option<serde_json::Value> {
    serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
}

fn extension_is_listed(installations: &Path) -> bool {
    read_json(installations)
        .and_then(|json| json.get("extensions")?.get(EXTENSION_ID).cloned())
        .is_some()
}

fn extension_is_disabled(settings: &Path) -> bool {
    read_json(settings)
        .and_then(|json| json.get("isEnabled")?.as_bool())
        .is_some_and(|enabled| !enabled)
}

pub fn claude_desktop_status() -> ClaudeDesktopStatus {
    match claude_desktop_data_dir() {
        Some(dir) => status_for_data_dir(&dir),
        None => ClaudeDesktopStatus::Unsupported,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn manifest_points_at_the_app_server_and_keeps_the_extension_identity() {
        let manifest =
            build_manifest("/Applications/Tolaria.app/Contents/Resources/mcp-server/index.js");
        assert_eq!(manifest["manifest_version"], "0.3");
        assert_eq!(manifest["name"], "tolaria");
        assert_eq!(manifest["author"]["name"], "Tolaria");
        assert_eq!(manifest["server"]["type"], "node");
        assert_eq!(
            manifest["server"]["entry_point"],
            manifest["server"]["mcp_config"]["args"][0]
        );
        assert_eq!(
            manifest["server"]["mcp_config"]["env"]["WS_UI_PORT"],
            "9711"
        );
        assert!(manifest["server"]["mcp_config"]["env"]["VAULT_PATH"].is_null());
        assert_eq!(
            EXTENSION_ID,
            format!("local.mcpb.{}.{}", "tolaria", EXTENSION_NAME)
        );
    }

    #[test]
    fn bundle_is_a_zip_with_manifest_and_icon() {
        let bytes = build_bundle("/app/mcp-server/index.js", b"png").unwrap();
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        let mut manifest = String::new();
        archive
            .by_name("manifest.json")
            .unwrap()
            .read_to_string(&mut manifest)
            .unwrap();
        let manifest: serde_json::Value = serde_json::from_str(&manifest).unwrap();
        assert_eq!(
            manifest["server"]["entry_point"],
            "/app/mcp-server/index.js"
        );
        let mut icon = Vec::new();
        archive
            .by_name("icon.png")
            .unwrap()
            .read_to_end(&mut icon)
            .unwrap();
        assert_eq!(icon, b"png");
        assert_eq!(archive.len(), 2);
    }

    fn data_dir_with(installations: Option<&str>, settings: Option<&str>) -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        if let Some(body) = installations {
            std::fs::write(tmp.path().join("extensions-installations.json"), body).unwrap();
        }
        if let Some(body) = settings {
            let dir = tmp.path().join("Claude Extensions Settings");
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join(format!("{EXTENSION_ID}.json")), body).unwrap();
        }
        tmp
    }

    fn listed() -> String {
        format!(r#"{{"extensions":{{"{EXTENSION_ID}":{{"id":"{EXTENSION_ID}"}}}}}}"#)
    }

    #[test]
    fn status_reports_missing_desktop_when_the_data_dir_is_absent() {
        assert_eq!(
            status_for_data_dir(Path::new("/nonexistent/claude-desktop")),
            ClaudeDesktopStatus::DesktopMissing
        );
    }

    #[test]
    fn status_distinguishes_not_installed_installed_and_disabled() {
        let none = data_dir_with(None, None);
        assert_eq!(
            status_for_data_dir(none.path()),
            ClaudeDesktopStatus::NotInstalled
        );

        let other = data_dir_with(Some(r#"{"extensions":{"x":{}}}"#), None);
        assert_eq!(
            status_for_data_dir(other.path()),
            ClaudeDesktopStatus::NotInstalled
        );

        let installed = data_dir_with(Some(&listed()), None);
        assert_eq!(
            status_for_data_dir(installed.path()),
            ClaudeDesktopStatus::Installed
        );

        let enabled = data_dir_with(Some(&listed()), Some(r#"{"isEnabled":true}"#));
        assert_eq!(
            status_for_data_dir(enabled.path()),
            ClaudeDesktopStatus::Installed
        );

        let disabled = data_dir_with(Some(&listed()), Some(r#"{"isEnabled":false}"#));
        assert_eq!(
            status_for_data_dir(disabled.path()),
            ClaudeDesktopStatus::Disabled
        );
    }

    #[test]
    fn status_tolerates_unreadable_or_reshaped_files() {
        let garbage = data_dir_with(Some("not json"), None);
        assert_eq!(
            status_for_data_dir(garbage.path()),
            ClaudeDesktopStatus::NotInstalled
        );

        let reshaped = data_dir_with(Some(&listed()), Some("[1,2]"));
        assert_eq!(
            status_for_data_dir(reshaped.path()),
            ClaudeDesktopStatus::Installed
        );
    }

    #[test]
    fn write_bundle_creates_a_private_parent_and_replaces_the_previous_bundle() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("a").join("b.mcpb");
        write_bundle(&path, b"old").unwrap();
        write_bundle(&path, b"new").unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), b"new");
        let leftovers = std::fs::read_dir(path.parent().unwrap()).unwrap().count();
        assert_eq!(leftovers, 1, "temporary files must not linger");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let dir_mode = std::fs::metadata(path.parent().unwrap())
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(dir_mode & 0o777, 0o700);
            assert_eq!(
                std::fs::metadata(&path).unwrap().permissions().mode() & 0o077,
                0
            );
        }
    }

    #[cfg(unix)]
    #[test]
    fn write_bundle_does_not_follow_a_symlink_at_the_destination() {
        let tmp = tempfile::tempdir().unwrap();
        let victim = tmp.path().join("victim");
        std::fs::write(&victim, b"keep").unwrap();
        let path = tmp.path().join("dir").join("b.mcpb");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::os::unix::fs::symlink(&victim, &path).unwrap();

        write_bundle(&path, b"bundle").unwrap();

        assert_eq!(std::fs::read(&victim).unwrap(), b"keep");
        assert_eq!(std::fs::read(&path).unwrap(), b"bundle");
        assert!(!std::fs::symlink_metadata(&path)
            .unwrap()
            .file_type()
            .is_symlink());
    }

    #[test]
    fn bundle_output_path_lives_in_the_user_cache_not_the_shared_temp_dir() {
        let path = bundle_output_path().unwrap();
        assert!(path.ends_with("tolaria/claude-desktop/tolaria.mcpb"));
        assert!(!path.starts_with(std::env::temp_dir()));
    }
}

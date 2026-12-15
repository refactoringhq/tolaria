use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;

use crate::app_config::{preferred_app_config_path, resolve_existing_or_preferred_app_config_path};
use crate::commands::expand_tilde;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct VaultEntry {
    pub label: String,
    pub path: String,
    #[serde(default)]
    pub alias: Option<String>,
    #[serde(default)]
    #[serde(rename = "shortLabel")]
    pub short_label: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub mounted: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct VaultList {
    pub vaults: Vec<VaultEntry>,
    pub active_vault: Option<String>,
    #[serde(default)]
    pub default_workspace_path: Option<String>,
    #[serde(default)]
    pub hidden_defaults: Vec<String>,
}

fn vault_list_path() -> Result<PathBuf, String> {
    resolve_existing_or_preferred_app_config_path("vaults.json")
}

fn load_at(path: &PathBuf) -> Result<VaultList, String> {
    if !path.exists() {
        return Ok(VaultList::default());
    }
    let content =
        fs::read_to_string(path).map_err(|e| format!("Failed to read vault list: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("Failed to parse vault list: {}", e))
}

fn save_at(path: &PathBuf, list: &VaultList) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory: {}", e))?;
    }
    let json = serde_json::to_string_pretty(list)
        .map_err(|e| format!("Failed to serialize vault list: {}", e))?;
    fs::write(path, json).map_err(|e| format!("Failed to write vault list: {}", e))
}

fn expand_optional_tilde_path(path: Option<String>) -> Option<String> {
    path.map(|value| expand_tilde(&value).into_owned())
}

fn normalize_vault_colors(mut list: VaultList) -> VaultList {
    for vault in &mut list.vaults {
        vault.color = vault
            .color
            .as_deref()
            .and_then(crate::workspace_colors::normalize);
    }
    list
}

fn expand_vault_list_paths(mut list: VaultList) -> VaultList {
    for vault in &mut list.vaults {
        vault.path = expand_tilde(&vault.path).into_owned();
    }
    list.active_vault = expand_optional_tilde_path(list.active_vault);
    list.default_workspace_path = expand_optional_tilde_path(list.default_workspace_path);
    list.hidden_defaults = list
        .hidden_defaults
        .into_iter()
        .map(|path| expand_tilde(&path).into_owned())
        .collect();
    list
}

fn apply_instance_launch(
    mut list: VaultList,
    launch: Option<&crate::vault_instance::VaultInstanceLaunch>,
) -> VaultList {
    if let Some(launch) = launch {
        list.active_vault = Some(launch.vault_path.to_string_lossy().into_owned());
    }
    list
}

fn preserve_shared_active_vault(
    mut next: VaultList,
    current: &VaultList,
    separate_instance: bool,
) -> VaultList {
    if separate_instance {
        next.active_vault.clone_from(&current.active_vault);
    }
    next
}

pub fn load_vault_list() -> Result<VaultList, String> {
    let launch = crate::vault_instance::current_launch();
    load_at(&vault_list_path()?)
        .map(expand_vault_list_paths)
        .map(normalize_vault_colors)
        .map(|list| apply_instance_launch(list, launch.as_ref()))
}

pub fn save_vault_list(list: &VaultList) -> Result<(), String> {
    let separate_instance = crate::vault_instance::is_separate_vault_instance();
    let current = load_at(&vault_list_path()?)?;
    let next = preserve_shared_active_vault(list.clone(), &current, separate_instance);
    save_at(
        &preferred_app_config_path("vaults.json")?,
        &normalize_vault_colors(next),
    )
}

pub fn load_mcp_allowed_roots() -> Result<Vec<String>, String> {
    let path = resolve_existing_or_preferred_app_config_path("mcp-allowed-roots.json")?;
    load_mcp_allowed_roots_at(&path)
}

fn load_mcp_allowed_roots_at(path: &PathBuf) -> Result<Vec<String>, String> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let content = fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&content).map_err(|error| error.to_string())
}

pub fn save_mcp_allowed_roots(roots: Vec<String>) -> Result<(), String> {
    save_mcp_allowed_roots_with_resolver(roots, || {
        resolve_existing_or_preferred_app_config_path("mcp-allowed-roots.json")
    })
}

fn save_mcp_allowed_roots_with_resolver(
    roots: Vec<String>,
    resolve_path: impl FnOnce() -> Result<PathBuf, String>,
) -> Result<(), String> {
    let roots: Vec<String> = roots
        .into_iter()
        .map(|root| root.trim().to_string())
        .filter(|root| !root.is_empty())
        .collect();
    let path = resolve_path()?;
    save_mcp_allowed_roots_at(&path, &roots)
}

fn save_mcp_allowed_roots_at(path: &PathBuf, roots: &[String]) -> Result<(), String> {
    let content = serde_json::to_string_pretty(roots).map_err(|error| error.to_string())?;
    atomic_write_with(path, |temporary_file| {
        temporary_file.write_all(content.as_bytes())
    })
    .map_err(|error| error.to_string())
}

fn atomic_write_with(
    path: &PathBuf,
    write_content: impl FnOnce(&mut fs::File) -> std::io::Result<()>,
) -> std::io::Result<()> {
    let parent = path.parent().ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "path has no parent directory",
        )
    })?;
    fs::create_dir_all(parent)?;
    let mut temporary_file = tempfile::NamedTempFile::new_in(parent)?;
    write_content(temporary_file.as_file_mut())?;
    temporary_file.as_file().sync_all()?;
    temporary_file
        .persist(path)
        .map_err(|persist_error| persist_error.error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_allowed_roots_are_empty_by_default_and_roundtrip() {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("mcp-allowed-roots.json");

        assert!(load_mcp_allowed_roots_at(&path).unwrap().is_empty());
        save_mcp_allowed_roots_at(&path, &["/home/user/notes".to_string()]).unwrap();

        assert_eq!(
            load_mcp_allowed_roots_at(&path).unwrap(),
            vec!["/home/user/notes"]
        );

        save_mcp_allowed_roots_at(&path, &["/home/user/updated-notes".to_string()]).unwrap();
        assert_eq!(
            load_mcp_allowed_roots_at(&path).unwrap(),
            vec!["/home/user/updated-notes"]
        );
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn saving_mcp_allowed_roots_updates_the_existing_legacy_file() {
        let dir = tempfile::TempDir::new().unwrap();
        let preferred_path = dir.path().join("preferred/mcp-allowed-roots.json");
        let legacy_path = dir.path().join("legacy/mcp-allowed-roots.json");
        save_mcp_allowed_roots_at(&legacy_path, &["/home/user/old".to_string()]).unwrap();

        save_mcp_allowed_roots_with_resolver(vec!["/home/user/new".to_string()], || {
            Ok(legacy_path.clone())
        })
        .unwrap();

        assert_eq!(
            load_mcp_allowed_roots_at(&legacy_path).unwrap(),
            vec!["/home/user/new"]
        );
        assert!(!preferred_path.exists());
    }

    #[test]
    fn interrupted_mcp_allowed_roots_write_preserves_the_saved_list() {
        use std::io::{self, Write};

        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("mcp-allowed-roots.json");
        save_mcp_allowed_roots_at(&path, &["/home/user/notes".to_string()]).unwrap();

        let result = atomic_write_with(&path, |temporary_file| {
            temporary_file.write_all(b"partial json")?;
            Err(io::Error::new(
                io::ErrorKind::Other,
                "simulated interrupted write",
            ))
        });

        assert!(result.is_err());
        assert_eq!(
            load_mcp_allowed_roots_at(&path).unwrap(),
            vec!["/home/user/notes"]
        );
    }

    fn save_and_reload(list: &VaultList) -> VaultList {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("vaults.json");
        save_at(&path, list).unwrap();
        load_at(&path).unwrap()
    }

    #[test]
    fn default_vault_list_is_empty() {
        let vl = VaultList::default();
        assert!(vl.vaults.is_empty());
        assert!(vl.active_vault.is_none());
    }

    #[test]
    fn roundtrip_preserves_data() {
        let list = VaultList {
            vaults: vec![
                VaultEntry {
                    label: "My Vault".to_string(),
                    path: "/Users/luca/Laputa".to_string(),
                    ..Default::default()
                },
                VaultEntry {
                    label: "Work".to_string(),
                    path: "/Users/luca/Work".to_string(),
                    ..Default::default()
                },
            ],
            active_vault: Some("/Users/luca/Laputa".to_string()),
            default_workspace_path: None,
            hidden_defaults: vec![],
        };
        let loaded = save_and_reload(&list);
        assert_eq!(loaded.vaults.len(), 2);
        assert_eq!(loaded.vaults[0].label, "My Vault");
        assert_eq!(loaded.vaults[0].path, "/Users/luca/Laputa");
        assert_eq!(loaded.vaults[1].label, "Work");
        assert_eq!(loaded.active_vault.as_deref(), Some("/Users/luca/Laputa"));
    }

    #[test]
    fn load_returns_default_for_missing_file() {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("nonexistent.json");
        let result = load_at(&path).unwrap();
        assert!(result.vaults.is_empty());
        assert!(result.active_vault.is_none());
    }

    #[test]
    fn load_returns_error_for_malformed_json() {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("bad.json");
        fs::write(&path, "not valid json{{{").unwrap();
        let err = load_at(&path).unwrap_err();
        assert!(err.contains("Failed to parse vault list"));
    }

    #[test]
    fn save_creates_parent_directories() {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("nested").join("dir").join("vaults.json");
        let list = VaultList {
            vaults: vec![VaultEntry {
                label: "Test".to_string(),
                path: "/tmp/test".to_string(),
                ..Default::default()
            }],
            active_vault: None,
            default_workspace_path: None,
            hidden_defaults: vec![],
        };
        save_at(&path, &list).unwrap();
        assert!(path.exists());
        let loaded = load_at(&path).unwrap();
        assert_eq!(loaded.vaults.len(), 1);
    }

    #[test]
    fn vault_list_path_returns_ok() {
        let result = vault_list_path();
        assert!(result.is_ok());
        let path = result.unwrap();
        let path = path.to_str().unwrap();
        assert!(path.contains("com.tolaria.app") || path.contains("com.laputa.app"));
    }

    #[test]
    fn preferred_vault_list_path_uses_tolaria_namespace() {
        let result = preferred_app_config_path("vaults.json");
        assert!(result.is_ok());
        assert!(result
            .unwrap()
            .to_str()
            .unwrap()
            .contains("com.tolaria.app"));
    }

    #[test]
    fn empty_vault_list_roundtrip() {
        let list = VaultList::default();
        let loaded = save_and_reload(&list);
        assert!(loaded.vaults.is_empty());
        assert!(loaded.active_vault.is_none());
        assert!(loaded.hidden_defaults.is_empty());
    }

    #[test]
    fn hidden_defaults_roundtrip() {
        let list = VaultList {
            vaults: vec![],
            active_vault: None,
            default_workspace_path: None,
            hidden_defaults: vec!["/Users/luca/Documents/Getting Started".to_string()],
        };
        let loaded = save_and_reload(&list);
        assert_eq!(loaded.hidden_defaults.len(), 1);
        assert_eq!(
            loaded.hidden_defaults[0],
            "/Users/luca/Documents/Getting Started"
        );
    }

    #[test]
    fn workspace_metadata_roundtrip() {
        let list = VaultList {
            vaults: vec![VaultEntry {
                label: "Team Notes".to_string(),
                path: "/tmp/team".to_string(),
                alias: Some("team".to_string()),
                short_label: Some("TN".to_string()),
                color: Some("green".to_string()),
                icon: Some("briefcase".to_string()),
                mounted: Some(false),
            }],
            active_vault: Some("/tmp/personal".to_string()),
            default_workspace_path: Some("/tmp/team".to_string()),
            hidden_defaults: vec![],
        };

        let loaded = save_and_reload(&list);

        assert_eq!(loaded.default_workspace_path.as_deref(), Some("/tmp/team"));
        assert_eq!(loaded.vaults[0].alias.as_deref(), Some("team"));
        assert_eq!(loaded.vaults[0].short_label.as_deref(), Some("TN"));
        assert_eq!(loaded.vaults[0].color.as_deref(), Some("green"));
        assert_eq!(loaded.vaults[0].icon.as_deref(), Some("briefcase"));
        assert_eq!(loaded.vaults[0].mounted, Some(false));
    }

    #[test]
    fn loaded_vault_list_expands_tilde_paths() {
        let home = dirs::home_dir().unwrap();
        let expected_vault = home.join("Workspace/refactoring-vault");
        let expected_hidden = home.join("Workspace/tolaria/demo-vault-v2");
        let list = VaultList {
            vaults: vec![VaultEntry {
                label: "Refactoring".to_string(),
                path: "~/Workspace/refactoring-vault".to_string(),
                ..Default::default()
            }],
            active_vault: Some("~/Workspace/refactoring-vault".to_string()),
            default_workspace_path: Some("~/Workspace/refactoring-vault".to_string()),
            hidden_defaults: vec!["~/Workspace/tolaria/demo-vault-v2".to_string()],
        };

        let loaded = expand_vault_list_paths(list);

        assert_eq!(loaded.vaults[0].path, expected_vault.to_string_lossy());
        assert_eq!(loaded.active_vault.as_deref(), expected_vault.to_str());
        assert_eq!(
            loaded.default_workspace_path.as_deref(),
            expected_vault.to_str()
        );
        assert_eq!(loaded.hidden_defaults[0], expected_hidden.to_string_lossy());
    }

    #[test]
    fn loaded_vault_list_normalizes_workspace_colors() {
        let list = VaultList {
            vaults: vec![
                VaultEntry {
                    label: "Supported".to_string(),
                    path: "/supported".to_string(),
                    color: Some(" Pink ".to_string()),
                    ..Default::default()
                },
                VaultEntry {
                    label: "Unknown".to_string(),
                    path: "/unknown".to_string(),
                    color: Some("cyan".to_string()),
                    ..Default::default()
                },
            ],
            ..VaultList::default()
        };

        let loaded = normalize_vault_colors(list);

        assert_eq!(loaded.vaults[0].color.as_deref(), Some("pink"));
        assert_eq!(loaded.vaults[1].color, None);
    }

    #[test]
    fn separate_instance_uses_its_launch_vault_without_changing_the_registry() {
        let persisted = VaultList {
            active_vault: Some("/vaults/main".to_string()),
            ..VaultList::default()
        };
        let launch = crate::vault_instance::VaultInstanceLaunch {
            vault_path: PathBuf::from("/vaults/work"),
            vault_color: Some("red".to_string()),
        };

        let loaded = apply_instance_launch(persisted.clone(), Some(&launch));
        let saved = preserve_shared_active_vault(loaded, &persisted, true);

        assert_eq!(saved.active_vault, persisted.active_vault);
    }

    #[test]
    fn load_legacy_format_without_hidden_defaults() {
        let dir = tempfile::TempDir::new().unwrap();
        let path = dir.path().join("legacy.json");
        // Simulate old format without hidden_defaults field
        fs::write(&path, r#"{"vaults":[],"active_vault":null}"#).unwrap();
        let loaded = load_at(&path).unwrap();
        assert!(loaded.hidden_defaults.is_empty());
    }
}

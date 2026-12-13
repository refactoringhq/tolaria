use super::*;
use crate::vault_list::{VaultEntry, VaultList};
use std::path::PathBuf;

fn vault(path: &str, ai_access: Option<&str>) -> VaultEntry {
    VaultEntry {
        label: path.to_string(),
        path: path.to_string(),
        ai_access: ai_access.map(str::to_string),
        ..VaultEntry::default()
    }
}

fn work_and_personal() -> VaultList {
    VaultList {
        vaults: vec![
            vault("/vaults/Work", Some("shared")),
            vault("/vaults/Personal/", Some("off")),
            vault("/vaults/Legacy", None),
        ],
        ..VaultList::default()
    }
}

#[test]
fn scope_rejects_vaults_whose_ai_access_is_off() {
    let scope = AiVaultScope::from_list(&work_and_personal());

    assert!(scope.allows("/vaults/Work"));
    assert!(scope.allows("/vaults/Legacy"));
    assert!(scope.allows("/vaults/Unregistered"));
    assert!(!scope.allows("/vaults/Personal"));
    assert!(!scope.allows("/vaults/Personal/"));
}

#[test]
fn scope_filters_string_and_path_lists_in_order() {
    let scope = AiVaultScope::from_list(&work_and_personal());

    assert_eq!(
        scope.filter_strings(vec![
            "/vaults/Personal".to_string(),
            "/vaults/Work".to_string(),
            "/vaults/Legacy".to_string(),
        ]),
        vec!["/vaults/Work".to_string(), "/vaults/Legacy".to_string()],
    );
    assert_eq!(
        scope.filter_paths(vec![
            PathBuf::from("/vaults/Work"),
            PathBuf::from("/vaults/Personal"),
        ]),
        vec![PathBuf::from("/vaults/Work")],
    );
}

#[test]
fn bridge_paths_fall_back_to_the_first_allowed_vault_when_primary_is_off() {
    let scope = AiVaultScope::from_list(&work_and_personal());

    let (primary, paths) = scope.bridge_paths(
        Some(PathBuf::from("/vaults/Personal")),
        vec![
            PathBuf::from("/vaults/Personal"),
            PathBuf::from("/vaults/Work"),
        ],
    );

    assert_eq!(primary, Some(PathBuf::from("/vaults/Work")));
    assert_eq!(paths, vec![PathBuf::from("/vaults/Work")]);
}

#[test]
fn bridge_paths_stop_the_bridge_when_every_vault_is_off() {
    let scope = AiVaultScope::from_list(&work_and_personal());

    let (primary, paths) = scope.bridge_paths(
        Some(PathBuf::from("/vaults/Personal")),
        vec![PathBuf::from("/vaults/Personal")],
    );

    assert_eq!(primary, None);
    assert!(paths.is_empty());
}

#[test]
fn require_allowed_reports_a_clear_error_for_off_vaults() {
    let scope = AiVaultScope::from_list(&work_and_personal());

    assert!(scope.require_allowed("/vaults/Work").is_ok());
    assert_eq!(
        scope.require_allowed("/vaults/Personal"),
        Err(AI_ACCESS_OFF_ERROR.to_string()),
    );
}

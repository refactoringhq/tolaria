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

    assert!(scope.shares("/vaults/Work"));
    assert!(scope.shares("/vaults/Legacy"));
    assert!(scope.shares("/vaults/Unregistered"));
    assert!(!scope.shares("/vaults/Personal"));
    assert!(!scope.shares("/vaults/Personal/"));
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

fn with_isolated_research() -> VaultList {
    let mut list = work_and_personal();
    list.vaults
        .push(vault("/vaults/Research", Some(AI_ACCESS_ISOLATED)));
    list
}

#[test]
fn isolated_vaults_are_not_shared_with_runs_started_elsewhere() {
    let scope = AiVaultScope::from_list(&with_isolated_research());

    assert!(!scope.shares("/vaults/Research"));
    assert!(!scope.shares("/vaults/Research/"));
    assert_eq!(
        scope.filter_strings(vec![
            "/vaults/Research".to_string(),
            "/vaults/Work".to_string(),
        ]),
        vec!["/vaults/Work".to_string()],
    );
}

#[test]
fn a_run_started_in_an_isolated_vault_sees_only_that_vault() {
    let scope = AiVaultScope::from_list(&with_isolated_research());

    assert_eq!(
        scope.run_vault_paths(
            "/vaults/Research",
            vec!["/vaults/Work".to_string(), "/vaults/Legacy".to_string()],
        ),
        Ok(vec!["/vaults/Research".to_string()]),
    );
}

#[test]
fn a_run_started_in_a_shared_vault_skips_isolated_and_off_vaults() {
    let scope = AiVaultScope::from_list(&with_isolated_research());

    assert_eq!(
        scope.run_vault_paths(
            "/vaults/Work",
            vec![
                "/vaults/Work".to_string(),
                "/vaults/Research".to_string(),
                "/vaults/Personal".to_string(),
                "/vaults/Legacy".to_string(),
            ],
        ),
        Ok(vec!["/vaults/Work".to_string(), "/vaults/Legacy".to_string()]),
    );
}

#[test]
fn a_run_started_in_an_off_vault_is_refused() {
    let scope = AiVaultScope::from_list(&with_isolated_research());

    assert_eq!(
        scope.run_vault_paths("/vaults/Personal", vec!["/vaults/Work".to_string()]),
        Err(AI_ACCESS_OFF_ERROR.to_string()),
    );
}

#[test]
fn bridge_paths_never_serve_isolated_vaults() {
    let scope = AiVaultScope::from_list(&with_isolated_research());

    let (primary, paths) = scope.bridge_paths(
        Some(PathBuf::from("/vaults/Research")),
        vec![
            PathBuf::from("/vaults/Research"),
            PathBuf::from("/vaults/Work"),
        ],
    );

    assert_eq!(primary, Some(PathBuf::from("/vaults/Work")));
    assert_eq!(paths, vec![PathBuf::from("/vaults/Work")]);
}

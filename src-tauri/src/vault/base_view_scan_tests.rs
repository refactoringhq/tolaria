//! Finding `.base` files in a vault, without ever writing them.

use super::base_filters::BaseViewWarningKind;
use super::base_views::scan_base_views;
use std::fs;

const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/src/vault/base_fixtures");

#[test]
fn scan_finds_nested_base_files_skips_hidden_folders_and_never_writes() {
    let vault = tempfile::TempDir::new().unwrap();
    let projects = fs::read(format!("{FIXTURES}/projects.base")).unwrap();
    fs::write(vault.path().join("projects.base"), &projects).unwrap();
    fs::create_dir_all(vault.path().join("Bases")).unwrap();
    fs::write(
        vault.path().join("Bases/reading.base"),
        "filters: 'status == \"done\"'",
    )
    .unwrap();
    fs::create_dir_all(vault.path().join(".obsidian")).unwrap();
    fs::write(vault.path().join(".obsidian/hidden.base"), "").unwrap();
    fs::create_dir_all(vault.path().join("views")).unwrap();
    fs::write(
        vault.path().join("views/inbox.yml"),
        "name: Inbox\nfilters:\n  all: []\n",
    )
    .unwrap();

    let views = scan_base_views(vault.path());

    let filenames: Vec<_> = views.iter().map(|view| view.filename.as_str()).collect();
    assert_eq!(filenames, vec!["Bases/reading.base", "projects.base"]);
    assert_eq!(views[1].definition.name, "projects");
    assert_eq!(
        fs::read(vault.path().join("projects.base")).unwrap(),
        projects
    );
}

#[test]
fn oversized_base_file_is_reported_as_invalid() {
    let vault = tempfile::TempDir::new().unwrap();
    let padding = "#".repeat(1024 * 1024 + 1);
    fs::write(
        vault.path().join("huge.base"),
        format!("{padding}\nfilters: 'status == \"a\"'"),
    )
    .unwrap();

    let views = scan_base_views(vault.path());

    assert_eq!(views[0].definition.name, "huge");
    assert_eq!(views[0].warnings[0].kind, BaseViewWarningKind::InvalidFile);
}

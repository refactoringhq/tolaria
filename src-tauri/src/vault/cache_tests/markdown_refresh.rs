use super::super::*;
use super::support::*;

const NOTE_COUNT: usize = 300;

/// A vault with many notes that link to their neighbour, plus one source
/// whose Markdown links name targets that do not exist yet.
fn build_linked_vault(vault: &Path) {
    for index in 0..NOTE_COUNT {
        let next = (index + 1) % NOTE_COUNT;
        create_test_file(
            vault,
            &format!("notes/note-{index}.md"),
            &format!("# Note {index}\n\nSee [next](note-{next}.md).\n"),
        );
    }
    create_test_file(
        vault,
        "notes/source.md",
        "# Source\n\nSee [later](later.md) and [spaced](My%20Idea.md).\n",
    );
    git_add_commit(vault, "linked vault");
}

fn entry<'a>(entries: &'a [VaultEntry], filename: &str) -> &'a VaultEntry {
    entries
        .iter()
        .find(|entry| entry.filename == filename)
        .unwrap()
}

fn scan_counting_parses(vault: &Path) -> (Vec<VaultEntry>, usize) {
    reset_parsed_file_count();
    let entries = scan_vault_cached(vault).unwrap();
    (entries, parsed_file_count())
}

#[test]
fn test_uncommitted_body_edit_parses_only_the_edited_note() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    build_linked_vault(vault);
    scan_vault_cached(vault).unwrap();

    create_test_file(vault, "notes/note-7.md", "# Note 7\n\nEdited body.\n");
    let (entries, parsed) = scan_counting_parses(vault);

    assert_eq!(parsed, 1, "one edited note must not re-parse the vault");
    assert!(entry(&entries, "note-7.md").outgoing_links.is_empty());
    assert_eq!(
        entry(&entries, "note-6.md").outgoing_links,
        vec!["notes/note-7"]
    );
}

#[test]
fn test_committed_body_edit_parses_only_the_edited_note() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    build_linked_vault(vault);
    scan_vault_cached(vault).unwrap();

    create_test_file(vault, "notes/note-7.md", "# Note 7\n\nPulled edit.\n");
    git_add_commit(vault, "edit one note");
    let (entries, parsed) = scan_counting_parses(vault);

    assert_eq!(
        parsed, 1,
        "one pulled note edit must not re-parse the vault"
    );
    assert_eq!(entry(&entries, "note-7.md").title, "Note 7");
}

#[test]
fn test_created_target_refreshes_only_its_link_sources() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    build_linked_vault(vault);
    let initial = scan_vault_cached(vault).unwrap();
    assert!(entry(&initial, "source.md").outgoing_links.is_empty());

    create_test_file(vault, "notes/later.md", "# Later\n");
    let (entries, parsed) = scan_counting_parses(vault);

    assert_eq!(
        entry(&entries, "source.md").outgoing_links,
        vec!["notes/later"]
    );
    assert_eq!(
        parsed, 2,
        "only the new note and its link source are parsed"
    );
}

#[test]
fn test_created_target_with_encoded_name_refreshes_its_link_source() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    build_linked_vault(vault);
    scan_vault_cached(vault).unwrap();

    create_test_file(vault, "notes/My Idea.md", "# My Idea\n");
    git_add_commit(vault, "create encoded target");
    let (entries, parsed) = scan_counting_parses(vault);

    assert_eq!(
        entry(&entries, "source.md").outgoing_links,
        vec!["notes/My Idea"]
    );
    assert_eq!(parsed, 2);
}

#[test]
fn test_deleted_target_refreshes_only_its_link_sources() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    build_linked_vault(vault);
    let initial = scan_vault_cached(vault).unwrap();
    assert_eq!(
        entry(&initial, "note-4.md").outgoing_links,
        vec!["notes/note-5"]
    );

    fs::remove_file(vault.join("notes/note-5.md")).unwrap();
    let (entries, parsed) = scan_counting_parses(vault);

    assert!(entry(&entries, "note-4.md").outgoing_links.is_empty());
    assert!(entries.iter().all(|entry| entry.filename != "note-5.md"));
    assert_eq!(
        parsed, 1,
        "only the note that linked to the deleted one is parsed"
    );
}

#[test]
fn test_created_target_with_accented_name_refreshes_its_link_source() {
    let (_lock, _cache_tmp, dir) = setup_git_vault();
    let vault = dir.path();
    create_test_file(vault, "source.md", "See [cafe](Caf%C3%A9.md).\n");
    create_test_file(vault, "other.md", "# Other\n");
    git_add_commit(vault, "source without accented target");
    scan_vault_cached(vault).unwrap();

    create_test_file(vault, "Café.md", "# Café\n");
    let (entries, parsed) = scan_counting_parses(vault);

    assert_eq!(entry(&entries, "source.md").outgoing_links, vec!["Café"]);
    assert_eq!(parsed, 2, "notes without a Markdown note link stay cached");
}

use super::*;

#[test]
fn test_extract_outgoing_links_preserves_delimiters_in_angle_paths_and_escaped_paths() {
    let root = tempfile::tempdir().unwrap();
    std::fs::write(root.path().join("a?b.md"), "").unwrap();
    std::fs::write(root.path().join("c#d.md"), "").unwrap();
    std::fs::write(root.path().join("b.md"), "").unwrap();
    std::fs::write(root.path().join("query.md"), "").unwrap();
    let source = root.path().join("source.md");
    let content = "[hash](<c#d.md>) [escaped](a\\?b.md#intro) [heading](<b.md#intro>) [query](<query.md?view=full>)";
    assert_eq!(
        extract_outgoing_links_in_vault(content, &source, root.path()),
        vec!["a?b", "b", "c#d", "query"]
    );
}

#[test]
fn test_extract_outgoing_links_decodes_percent_encoded_path_bytes() {
    let root = tempfile::tempdir().unwrap();
    for name in [
        "My Note.md",
        "café.md",
        "100%.md",
        "plus+sign.md",
        "hash#name.md",
    ] {
        std::fs::write(root.path().join(name), "").unwrap();
    }
    let source = root.path().join("source.md");
    let content = "[space](My%20Note.md) [unicode](caf%C3%A9.md) [percent](100%25.md) [plus](plus+sign.md) [hash](hash%23name.md)";

    assert_eq!(
        extract_outgoing_links_in_vault(content, &source, root.path()),
        vec!["100%", "My Note", "café", "hash#name", "plus+sign"]
    );
}

#[test]
fn test_extract_outgoing_links_ignores_windows_drive_absolute_paths() {
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(root.path().join("C:/notes")).unwrap();
    std::fs::write(root.path().join("C:/notes/note.md"), "").unwrap();
    let source = root.path().join("source.md");

    assert!(
        extract_outgoing_links_in_vault("[drive](C:/notes/note.md)", &source, root.path())
            .is_empty()
    );
}

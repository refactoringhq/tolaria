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

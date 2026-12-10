use super::*;

#[test]
fn test_extract_outgoing_links_includes_standard_markdown_destinations() {
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir(root.path().join("sub")).unwrap();
    std::fs::write(root.path().join("b.md"), "").unwrap();
    std::fs::write(root.path().join("sub/c.md"), "").unwrap();
    std::fs::write(root.path().join("ignored.md"), "").unwrap();
    let source = root.path().join("a.md");
    let content = "See [[b]] and [B](b.md) and [C](sub/c.md#intro). ![image](ignored.png) [site](https://example.com) [mail](mailto:a@example.com) ` [code](ignored.md) `\n```md\n[x](ignored.md)\n```\n    [indented](ignored.md)";
    let links = extract_outgoing_links_in_vault(content, &source, root.path());
    assert_eq!(links, vec!["b", "sub/c"]);
}

#[test]
fn test_extract_outgoing_links_ignores_nested_image_labels() {
    let root = tempfile::tempdir().unwrap();
    std::fs::write(root.path().join("note.md"), "").unwrap();
    let source = root.path().join("source.md");

    assert!(
        extract_outgoing_links_in_vault("![alt [nested]](note.md)", &source, root.path())
            .is_empty()
    );
}

#[test]
fn test_extract_outgoing_links_ignores_unclosed_fenced_code_to_eof() {
    let root = tempfile::tempdir().unwrap();
    std::fs::write(root.path().join("real.md"), "").unwrap();
    std::fs::write(root.path().join("fake.md"), "").unwrap();
    std::fs::write(root.path().join("inline.md"), "").unwrap();
    let source = root.path().join("a.md");
    let content = "[real](real.md)\n\n~~~md\n[fake](fake.md)\n~~~\n`code span starts\n[link](inline.md) and ends`";

    assert_eq!(
        extract_outgoing_links_in_vault(content, &source, root.path()),
        vec!["real"]
    );
}

#[test]
fn test_extract_outgoing_links_normalizes_root_and_encoded_markdown_paths() {
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir(root.path().join("sub")).unwrap();
    std::fs::write(root.path().join("sub/c.md"), "").unwrap();
    std::fs::write(root.path().join("My Note.md"), "").unwrap();
    std::fs::write(root.path().join("sub/part(2).md"), "").unwrap();
    std::fs::write(root.path().join("sub/escaped(3).md"), "").unwrap();
    std::fs::write(root.path().join("sub/mixed.Md"), "").unwrap();
    let source = root.path().join("folder/a.md");
    std::fs::create_dir(root.path().join("folder")).unwrap();
    let links = extract_outgoing_links_in_vault(
        r"[root](/sub/c.md) [space](<../My%20Note.md>) [paren](../sub/part(2).md) [escaped](../sub/escaped\(3\).md) [mixed](../sub/mixed.Md)",
        &source,
        root.path(),
    );
    assert_eq!(
        links,
        vec![
            "My Note",
            "sub/c",
            "sub/escaped(3)",
            "sub/mixed",
            "sub/part(2)"
        ]
    );
}

#[test]
fn test_extract_outgoing_links_preserves_non_escape_backslashes_in_paths() {
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir(root.path().join("folder")).unwrap();
    let literal_backslash_note = root.path().join(r"folder\note.md");
    std::fs::write(literal_backslash_note, "").unwrap();
    let source = root.path().join("a.md");

    assert_eq!(
        extract_outgoing_links_in_vault(r"[note](folder\note.md)", &source, root.path()),
        vec![if cfg!(windows) {
            "folder/note"
        } else {
            r"folder\note"
        }]
    );
}

#[test]
fn test_extract_outgoing_links_resolves_parent_and_ignores_missing_or_outside_targets() {
    let root = tempfile::tempdir().unwrap();
    std::fs::create_dir(root.path().join("sub")).unwrap();
    std::fs::create_dir(root.path().join("notes")).unwrap();
    std::fs::write(root.path().join("parent.md"), "").unwrap();
    std::fs::write(root.path().join("sub/2026:plan.md"), "").unwrap();
    std::fs::write(root.path().join("sub/notes:plan.md"), "").unwrap();
    std::fs::write(root.path().join("notes/2026:plan.md"), "").unwrap();
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(outside.path().join("outside.md"), "").unwrap();
    let source = root.path().join("sub/a.md");
    let content = "[parent](../parent.md) [colon](../notes/2026:plan.md) [bare colon](2026:plan.md) [named colon](notes:plan.md) [missing](missing.md) [escape](../../outside.md)";
    assert_eq!(
        extract_outgoing_links_in_vault(content, &source, root.path()),
        vec![
            "notes/2026:plan",
            "parent",
            "sub/2026:plan",
        ]
    );
}

#[test]
fn test_extract_outgoing_links_accepts_balanced_parentheses_in_bare_destinations() {
    let root = tempfile::tempdir().unwrap();
    std::fs::write(root.path().join("part(2).md"), "").unwrap();
    let source = root.path().join("source.md");

    assert_eq!(
        extract_outgoing_links_in_vault("[part](part(2).md)", &source, root.path()),
        vec!["part(2)"],
    );
}

#[test]
fn test_extract_outgoing_links_ignores_unmatched_closing_label_bracket() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("b.md"), "# B").unwrap();
    let content = "text](b.md) and [valid](b.md)";
    assert_eq!(
        extract_outgoing_links_in_vault(content, &source, root.path()),
        vec!["b"]
    );
    assert!(extract_outgoing_links_in_vault("text](b.md)", &source, root.path()).is_empty());
}

#[test]
fn test_extract_outgoing_links_ignores_malformed_multiline_label() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("note.md"), "").unwrap();

    assert!(
        extract_outgoing_links_in_vault("[label]\nprose](note.md)", &source, root.path())
            .is_empty()
    );
}

#[test]
fn test_extract_outgoing_links_does_not_pair_label_with_unmatched_bracket_on_prior_line() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("note.md"), "").unwrap();

    assert!(extract_outgoing_links_in_vault(
        "Unmatched [ prose\nprose](note.md)",
        &source,
        root.path()
    )
    .is_empty());
    assert_eq!(
        extract_outgoing_links_in_vault(
            "Unmatched [ prose\n[valid](note.md)",
            &source,
            root.path()
        ),
        vec!["note"]
    );
}

#[test]
fn test_extract_outgoing_links_ignores_all_uri_schemes() {
    let root = tempfile::tempdir().unwrap();
    for scheme in ["ftp", "tel", "data", "custom+v1"] {
        std::fs::write(root.path().join(format!("{scheme}:target.md")), "").unwrap();
        let content = format!("[external]({scheme}:target.md)");
        assert!(extract_outgoing_links_in_vault(
            &content,
            &root.path().join("source.md"),
            root.path()
        )
        .is_empty());
    }
}

#[test]
fn test_extract_outgoing_links_resolves_labels_with_nested_brackets() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("c.md"), "").unwrap();

    assert_eq!(
        extract_outgoing_links_in_vault("[outer [text]](c.md)", &source, root.path()),
        vec!["c"]
    );
}

#[test]
fn test_extract_outgoing_links_malformed_destination_does_not_hide_later_link() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("c.md"), "").unwrap();

    assert_eq!(
        extract_outgoing_links_in_vault("[broken](prefix [valid](c.md)", &source, root.path()),
        vec!["c"]
    );
}

#[test]
fn test_extract_outgoing_links_accepts_link_followed_by_prose() {
    let root = tempfile::tempdir().unwrap();
    let source = root.path().join("a.md");
    std::fs::write(root.path().join("note.md"), "").unwrap();

    assert_eq!(
        extract_outgoing_links_in_vault("[label](note.md) prose", &source, root.path()),
        vec!["note"]
    );
}

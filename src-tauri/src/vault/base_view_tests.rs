//! Each supported Obsidian Bases filter operator, read from a fixture written after the
//! Obsidian Bases syntax documentation and evaluated with the saved View evaluator.

use super::base_filters::BaseViewWarningKind;
use super::base_views::{parse_base_view, scan_base_views};
use super::views::evaluate_view;
use super::VaultEntry;
use serde_json::json;
use std::fs;

const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/src/vault/base_fixtures");

fn note(title: &str, properties: serde_json::Value) -> VaultEntry {
    let mut entry = VaultEntry {
        title: title.to_string(),
        filename: format!("{title}.md"),
        ..VaultEntry::default()
    };
    if let Some(status) = properties.get("status").and_then(|value| value.as_str()) {
        entry.status = Some(status.to_string());
    }
    if let serde_json::Value::Object(map) = properties {
        entry.properties = map.into_iter().collect();
    }
    entry
}

fn notes() -> Vec<VaultEntry> {
    vec![
        note(
            "alpha",
            json!({"tags": ["project", "active"], "status": "active", "due": "2025-01-10"}),
        ),
        note(
            "beta",
            json!({"tags": ["project"], "status": "done", "due": "2026-06-01"}),
        ),
        note("gamma", json!({"tags": ["writing"], "status": "draft"})),
        note("delta", json!({"status": "active", "due": "2025-03-01"})),
        note(
            "epsilon",
            json!({"tags": "writing", "status": "done", "due": "2025-09-01"}),
        ),
    ]
}

fn read_fixture(name: &str) -> (super::views::ViewDefinition, Vec<super::BaseViewWarning>) {
    let content = fs::read_to_string(format!("{FIXTURES}/{name}.base")).unwrap();
    parse_base_view(name, &content)
}

fn matching_titles(name: &str) -> Vec<String> {
    let (definition, warnings) = read_fixture(name);
    assert!(warnings.is_empty(), "{name} warnings: {warnings:?}");
    let entries = notes();
    evaluate_view(&definition, &entries)
        .into_iter()
        .map(|index| entries[index].title.clone())
        .collect()
}

macro_rules! operator_test {
    ($test:ident, $fixture:literal, [$($title:literal),*]) => {
        #[test]
        fn $test() {
            let expected: Vec<String> = vec![$($title.to_string()),*];
            assert_eq!(matching_titles($fixture), expected);
        }
    };
}

operator_test!(
    has_tag_keeps_notes_with_the_tag,
    "projects",
    ["alpha", "beta"]
);
operator_test!(
    has_tag_with_several_tags_matches_any,
    "has-tag",
    ["alpha", "gamma", "epsilon"]
);
operator_test!(and_group_requires_every_filter, "and", ["alpha"]);
operator_test!(
    or_group_requires_one_filter,
    "or",
    ["beta", "gamma", "epsilon"]
);
operator_test!(not_group_excludes_every_filter, "not", ["gamma", "epsilon"]);
operator_test!(
    equals_compares_property_values,
    "equals",
    ["alpha", "delta"]
);
operator_test!(
    not_equals_accepts_note_namespace,
    "not-equals",
    ["beta", "gamma", "epsilon"]
);
operator_test!(less_than_date_means_before, "before", ["alpha", "delta"]);
operator_test!(greater_than_date_means_after, "after", ["beta", "epsilon"]);
operator_test!(
    contains_matches_part_of_a_value,
    "contains",
    ["alpha", "delta"]
);
operator_test!(is_empty_keeps_notes_without_a_value, "is-empty", ["gamma"]);
operator_test!(
    has_property_keeps_notes_with_a_value,
    "has-property",
    ["alpha", "beta", "delta", "epsilon"]
);
operator_test!(
    bang_negates_a_function,
    "negation",
    ["gamma", "delta", "epsilon"]
);
operator_test!(double_ampersand_joins_filters, "logical-and", ["alpha"]);
operator_test!(
    double_pipe_and_parentheses_group_filters,
    "logical-or",
    ["beta", "epsilon"]
);
operator_test!(view_filters_add_to_file_filters, "view-filters", ["alpha"]);

#[test]
fn projects_base_reads_name_sort_and_columns() {
    let (definition, _) = read_fixture("projects");
    assert_eq!(definition.name, "projects");
    assert_eq!(definition.sort.as_deref(), Some("modified:desc"));
    assert_eq!(definition.list_properties_display, vec!["status", "due"]);
    assert!(definition.presentation.is_none());
}

#[test]
fn tolaria_keys_carry_icon_color_order_and_layout() {
    let (definition, warnings) = read_fixture("tolaria-keys");
    assert!(warnings.is_empty());
    assert_eq!(definition.icon.as_deref(), Some("rocket"));
    assert_eq!(definition.color.as_deref(), Some("blue"));
    assert_eq!(definition.order, Some(2));
    assert_eq!(definition.sort.as_deref(), Some("property:priority:asc"));
    let presentation = definition.presentation.unwrap();
    assert_eq!(presentation["type"].as_str(), Some("kanban"));
    assert_eq!(presentation["collapsedColumns"][0].as_str(), Some("done"));
}

fn assert_shows_no_notes(name: &str) {
    let (definition, _) = read_fixture(name);
    assert!(evaluate_view(&definition, &notes()).is_empty());
}

#[test]
fn unsupported_filter_warns_and_matches_nothing() {
    let (_, warnings) = read_fixture("unsupported-filter");
    assert_eq!(warnings.len(), 1);
    assert_eq!(warnings[0].kind, BaseViewWarningKind::UnsupportedFilter);
    assert_eq!(warnings[0].expression, "file.inFolder(\"Projects\")");
    assert_shows_no_notes("unsupported-filter");
}

#[test]
fn formulas_warn_and_formula_filters_match_nothing() {
    let (_, warnings) = read_fixture("unsupported-formula");
    let kinds: Vec<_> = warnings.iter().map(|warning| warning.kind).collect();
    assert_eq!(
        kinds,
        vec![
            BaseViewWarningKind::UnsupportedFormula,
            BaseViewWarningKind::UnsupportedFilter
        ]
    );
    assert_eq!(warnings[0].expression, "days_left: (due - today()).days");
    assert_shows_no_notes("unsupported-formula");
}

#[test]
fn unsupported_expressions_are_rejected_whole() {
    let expressions = [
        "priority > 3",
        "due >= date(\"2025-01-01\")",
        "due < date(\"2025-01-01\") || !(due > today())",
        "note[\"my prop\"] == 1",
        "file.hasLink(\"x\")",
        "status ==",
        "1 == 1.5",
        "\"unterminated",
        "file.folder == \"x\"",
        "status.contains(other)",
        "!file.hasTag(\"x\") && price - 3",
    ];
    for expression in expressions {
        let content = format!("filters: '{}'", expression.replace('\'', "''"));
        let (_, warnings) = parse_base_view("x", &content);
        assert_eq!(warnings.len(), 1, "{expression}");
        assert_eq!(warnings[0].kind, BaseViewWarningKind::UnsupportedFilter);
    }
}

#[test]
fn literals_compare_from_either_side() {
    let (definition, warnings) =
        parse_base_view("x", "filters: '\"active\" == status && true != archived'");
    assert!(warnings.is_empty());
    let entries = notes();
    assert_eq!(evaluate_view(&definition, &entries), vec![0, 3]);
    let (single_quoted, warnings) = parse_base_view("x", "filters: \"status == 'done'\"");
    assert!(warnings.is_empty());
    assert_eq!(evaluate_view(&single_quoted, &entries), vec![1, 4]);
}

#[test]
fn invalid_yaml_shows_a_warning_and_no_notes() {
    for content in ["filters: [unclosed", "- just\n- a list"] {
        let (definition, warnings) = parse_base_view("broken", content);
        assert_eq!(definition.name, "broken");
        assert_eq!(warnings[0].kind, BaseViewWarningKind::InvalidFile);
        assert!(evaluate_view(&definition, &notes()).is_empty());
    }
}

#[test]
fn empty_base_file_lists_every_note() {
    let (definition, warnings) = parse_base_view("all", "");
    assert!(warnings.is_empty());
    assert_eq!(evaluate_view(&definition, &notes()).len(), 5);
}

#[test]
fn malformed_groups_warn() {
    let documents = [
        "filters:\n  and: file.hasTag(\"x\")",
        "filters:\n  xor:\n    - status == \"a\"",
        "filters: 42",
        "filters:\n  not:\n    - due > today()",
    ];
    for content in documents {
        let (_, warnings) = parse_base_view("x", content);
        assert!(!warnings.is_empty(), "{content}");
    }
}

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

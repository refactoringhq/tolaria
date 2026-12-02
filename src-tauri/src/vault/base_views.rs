//! Read-only reader for Obsidian Bases (`.base`) files as saved Views (ADR 0317).
//!
//! The reader never writes, renames or deletes a `.base` file. Each file becomes one
//! View named after the file; its first `views` entry supplies the sort, the listed
//! properties and the optional Tolaria-specific `tolaria` keys.

use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use walkdir::{DirEntry, WalkDir};

use super::base_filters::{convert_base_filter, BaseViewWarning, BaseViewWarningKind};
use super::views::{FilterGroup, FilterNode, ViewDefinition};

/// A `.base` file read as a saved View. `filename` is the vault-relative path.
#[derive(Debug, Serialize, Clone)]
pub struct BaseViewFile {
    pub filename: String,
    pub definition: ViewDefinition,
    pub warnings: Vec<BaseViewWarning>,
}

type YamlMap = serde_yaml::Mapping;

/// Finds every `.base` file in the vault (hidden folders excluded) and reads it as a View.
pub fn scan_base_views(vault_path: &Path) -> Vec<BaseViewFile> {
    let mut views: Vec<BaseViewFile> = base_files(vault_path)
        .into_iter()
        .filter_map(|path| read_base_view(vault_path, &path))
        .collect();
    views.sort_by(|left, right| left.filename.cmp(&right.filename));
    views
}

fn base_files(vault_path: &Path) -> Vec<PathBuf> {
    WalkDir::new(vault_path)
        .into_iter()
        .filter_entry(|entry| entry.depth() == 0 || !is_hidden(entry))
        .filter_map(Result::ok)
        .filter(is_base_file)
        .map(DirEntry::into_path)
        .collect()
}

fn is_hidden(entry: &DirEntry) -> bool {
    entry.file_name().to_string_lossy().starts_with('.')
}

fn is_base_file(entry: &DirEntry) -> bool {
    entry.file_type().is_file() && entry.path().extension().is_some_and(|ext| ext == "base")
}

fn read_base_view(vault_path: &Path, path: &Path) -> Option<BaseViewFile> {
    let relative = path.strip_prefix(vault_path).ok()?;
    let filename = relative
        .components()
        .map(|part| part.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/");
    let name = path.file_stem()?.to_string_lossy().to_string();
    let (definition, warnings) = match read_bounded(path) {
        Ok(content) => parse_base_view(&name, &content),
        Err(error) => {
            log::warn!("Failed to read base file {:?}: {}", filename, error);
            invalid_base_view(&name)
        }
    };
    Some(BaseViewFile {
        filename,
        definition,
        warnings,
    })
}

/// Larger `.base` files are reported as invalid instead of parsed.
const MAX_BASE_FILE_BYTES: u64 = 1024 * 1024;

/// Reads at most one byte past the limit from a single handle, so the cap holds even if
/// the file grows or is replaced while it is read.
fn read_bounded(path: &Path) -> std::io::Result<String> {
    let mut content = String::new();
    fs::File::open(path)?
        .take(MAX_BASE_FILE_BYTES + 1)
        .read_to_string(&mut content)?;
    if content.len() as u64 > MAX_BASE_FILE_BYTES {
        return Err(std::io::Error::other("file is larger than 1 MiB"));
    }
    Ok(content)
}

/// Parses the contents of a `.base` file into a View definition and its warnings.
pub fn parse_base_view(name: &str, content: &str) -> (ViewDefinition, Vec<BaseViewWarning>) {
    let mut warnings = Vec::new();
    let document = match serde_yaml::from_str::<serde_yaml::Value>(content) {
        Ok(serde_yaml::Value::Mapping(document)) => document,
        Ok(serde_yaml::Value::Null) => YamlMap::new(),
        _ => return invalid_base_view(name),
    };
    let view = first_view(&document);
    collect_formula_warnings(&document, &mut warnings);
    let filters = view_filters(&document, &view, &mut warnings);
    let definition = view_definition(name, &view, filters);
    (definition, warnings)
}

fn invalid_base_view(name: &str) -> (ViewDefinition, Vec<BaseViewWarning>) {
    let warning = BaseViewWarning::new(BaseViewWarningKind::InvalidFile, format!("{name}.base"));
    let definition = view_definition(name, &YamlMap::new(), never_matches_group());
    (definition, vec![warning])
}

fn never_matches_group() -> FilterGroup {
    FilterGroup::Any(Vec::new())
}

fn get<'a>(map: &'a YamlMap, key: &str) -> Option<&'a serde_yaml::Value> {
    map.get(serde_yaml::Value::String(key.to_string()))
}

fn get_str<'a>(map: &'a YamlMap, key: &str) -> Option<&'a str> {
    get(map, key).and_then(serde_yaml::Value::as_str)
}

fn first_view(document: &YamlMap) -> YamlMap {
    get(document, "views")
        .and_then(serde_yaml::Value::as_sequence)
        .and_then(|views| views.first())
        .and_then(serde_yaml::Value::as_mapping)
        .cloned()
        .unwrap_or_default()
}

fn collect_formula_warnings(document: &YamlMap, warnings: &mut Vec<BaseViewWarning>) {
    let Some(formulas) = get(document, "formulas").and_then(serde_yaml::Value::as_mapping) else {
        return;
    };
    for (name, expression) in formulas {
        let name = name.as_str().unwrap_or_default();
        let expression = expression.as_str().unwrap_or_default();
        warnings.push(BaseViewWarning::new(
            BaseViewWarningKind::UnsupportedFormula,
            format!("{name}: {expression}"),
        ));
    }
}

/// The file-level `filters` and the view's own `filters` must both match.
fn view_filters(
    document: &YamlMap,
    view: &YamlMap,
    warnings: &mut Vec<BaseViewWarning>,
) -> FilterGroup {
    let nodes: Vec<FilterNode> = [get(document, "filters"), get(view, "filters")]
        .into_iter()
        .flatten()
        .map(|filter| convert_base_filter(filter, warnings))
        .collect();
    match nodes.as_slice() {
        [FilterNode::Group(group)] => group.clone(),
        _ => FilterGroup::All(nodes),
    }
}

fn view_definition(name: &str, view: &YamlMap, filters: FilterGroup) -> ViewDefinition {
    let tolaria = get(view, "tolaria")
        .and_then(serde_yaml::Value::as_mapping)
        .cloned()
        .unwrap_or_default();
    ViewDefinition {
        name: name.to_string(),
        icon: get_str(&tolaria, "icon").map(str::to_string),
        color: get_str(&tolaria, "color").map(str::to_string),
        order: get(&tolaria, "order").and_then(serde_yaml::Value::as_i64),
        sort: view_sort(view),
        list_properties_display: listed_properties(view),
        filters,
        presentation: get(&tolaria, "presentation").cloned(),
    }
}

/// The first Bases `sort` entry as a Tolaria sort string (`modified:desc`, `property:x:asc`).
fn view_sort(view: &YamlMap) -> Option<String> {
    let first = first_sort_entry(view)?;
    let option = sort_option(get_str(first, "property")?)?;
    Some(format!("{option}:{}", sort_direction(first)))
}

fn first_sort_entry(view: &YamlMap) -> Option<&YamlMap> {
    get(view, "sort")?.as_sequence()?.first()?.as_mapping()
}

fn sort_direction(entry: &YamlMap) -> &'static str {
    match get_str(entry, "direction") {
        Some(direction) if direction.eq_ignore_ascii_case("desc") => "desc",
        _ => "asc",
    }
}

/// Bases file fields that match a built-in Tolaria sort.
const FILE_SORT_OPTIONS: [(&str, &str); 4] = [
    ("file.mtime", "modified"),
    ("file.ctime", "created"),
    ("file.name", "title"),
    ("file.basename", "title"),
];

fn sort_option(property: &str) -> Option<String> {
    if let Some((_, option)) = FILE_SORT_OPTIONS
        .iter()
        .find(|(field, _)| *field == property)
    {
        return Some(option.to_string());
    }
    let name = note_property(property)?;
    Some(if name == "status" {
        name.to_string()
    } else {
        format!("property:{name}")
    })
}

/// `note.x` and bare `x` name a note property; `file.*` and `formula.*` do not.
fn note_property(property: &str) -> Option<&str> {
    let name = property.strip_prefix("note.").unwrap_or(property);
    if name.is_empty() || name.contains('.') {
        return None;
    }
    Some(name)
}

/// The Bases `order` list (visible columns) as the properties a list View shows.
fn listed_properties(view: &YamlMap) -> Vec<String> {
    get(view, "order")
        .and_then(serde_yaml::Value::as_sequence)
        .map(|order| {
            order
                .iter()
                .filter_map(serde_yaml::Value::as_str)
                .filter_map(note_property)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

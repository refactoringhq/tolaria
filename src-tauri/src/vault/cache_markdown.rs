use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use super::super::path_identity::{normalize_relative_path, relative_path_key};
use super::{to_relative_path, VaultEntry};

/// Changed paths plus the Markdown sources whose links may resolve differently.
///
/// Markdown links resolve only to `.md` files that exist, so a body edit never
/// changes another note's links. Only a created, deleted or case-renamed note
/// does, and only for the notes that name it.
pub(super) fn markdown_paths_to_refresh(
    vault: &Path,
    entries: &[VaultEntry],
    changed_paths: &[String],
) -> Vec<String> {
    let targets = TargetChanges::new(vault, entries, changed_paths);
    let mut paths = changed_paths.to_vec();
    if targets.is_empty() {
        return paths;
    }
    let mut seen: HashSet<String> = paths.iter().map(|path| relative_path_key(path)).collect();
    for entry in entries.iter().filter(|entry| is_markdown_path(&entry.path)) {
        let relative = to_relative_path(&entry.path, vault);
        if !seen.contains(&relative_path_key(&relative)) && targets.may_be_linked_from(entry) {
            seen.insert(relative_path_key(&relative));
            paths.push(relative);
        }
    }
    paths
}

/// Note paths that appeared or disappeared since the cache was written.
#[derive(Default)]
struct TargetChanges {
    /// Case-folded file names a link source must mention to reach a new target.
    created_names: Vec<String>,
    /// Case-folded vault-relative stems, as stored in `outgoing_links`.
    removed_stems: HashSet<String>,
}

impl TargetChanges {
    fn new(vault: &Path, entries: &[VaultEntry], changed_paths: &[String]) -> Self {
        let cached = cached_relative_paths(vault, entries);
        let mut changes = Self::default();
        for path in changed_paths.iter().filter(|path| is_markdown_path(path)) {
            changes.record(vault, &cached, &normalize_relative_path(path));
        }
        changes
    }

    fn record(&mut self, vault: &Path, cached: &HashMap<String, String>, path: &str) {
        let cached_path = cached.get(&relative_path_key(path));
        let on_disk = vault.join(path).is_file();
        if on_disk && cached_path.map(String::as_str) != Some(path) {
            self.created_names.push(link_needle(path));
        }
        if let Some(cached_path) = cached_path.filter(|cached| !on_disk || *cached != path) {
            self.removed_stems.insert(markdown_stem_key(cached_path));
        }
    }

    fn is_empty(&self) -> bool {
        self.created_names.is_empty() && self.removed_stems.is_empty()
    }

    fn may_be_linked_from(&self, entry: &VaultEntry) -> bool {
        self.links_to_removed(entry) || self.mentions_created(entry)
    }

    fn links_to_removed(&self, entry: &VaultEntry) -> bool {
        entry
            .outgoing_links
            .iter()
            .any(|link| self.removed_stems.contains(&link.to_lowercase()))
    }

    fn mentions_created(&self, entry: &VaultEntry) -> bool {
        if self.created_names.is_empty() {
            return false;
        }
        let Ok(bytes) = fs::read(&entry.path) else {
            return true;
        };
        let text = link_search_text(&bytes);
        self.created_names.iter().any(|name| text.contains(name))
    }
}

fn cached_relative_paths(vault: &Path, entries: &[VaultEntry]) -> HashMap<String, String> {
    entries
        .iter()
        .filter(|entry| is_markdown_path(&entry.path))
        .map(|entry| {
            let relative = to_relative_path(&entry.path, vault);
            (relative_path_key(&relative), relative)
        })
        .collect()
}

fn markdown_stem_key(path: &str) -> String {
    let stem = path.get(..path.len().saturating_sub(3)).unwrap_or(path);
    stem.to_lowercase()
}

/// The text a link to `path` must contain once decoded. A link destination
/// always ends in the target's file name, whatever relative form it uses.
fn link_needle(path: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or(path);
    if name.chars().all(is_normalization_stable) {
        name.to_lowercase()
    } else {
        // NFC and NFD spellings of the same name differ byte for byte, so fall
        // back to any Markdown note link rather than miss a source.
        ".md".to_string()
    }
}

fn is_normalization_stable(character: char) -> bool {
    character.is_ascii()
        || matches!(character, '\u{3000}'..='\u{303F}' | '\u{3400}'..='\u{4DBF}' | '\u{4E00}'..='\u{9FFF}')
}

/// Note text with percent-encoding and Markdown escapes removed and case folded,
/// so a plain substring check covers every spelling the link parser accepts.
fn link_search_text(bytes: &[u8]) -> String {
    let decoded = percent_encoding::percent_decode(bytes).decode_utf8_lossy();
    decoded.replace('\\', "").to_lowercase()
}

fn is_markdown_path(path: &str) -> bool {
    Path::new(path)
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
}

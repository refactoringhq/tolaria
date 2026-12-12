use std::path::Path;

use super::super::path_identity::push_unique_relative_path;
use super::{to_relative_path, VaultEntry};

/// Refresh Markdown sources when a note target changes. Missing targets are not
/// present in the reverse-link index, so cached links cannot identify those sources.
pub(super) fn markdown_paths_to_refresh(
    vault: &Path,
    entries: &[VaultEntry],
    changed_paths: &[String],
) -> Vec<String> {
    let has_changed_note = changed_paths
        .iter()
        .any(|path| is_markdown_path(Path::new(path)));
    if !has_changed_note {
        return changed_paths.to_vec();
    }

    let mut paths = changed_paths.to_vec();
    for entry in entries {
        if is_markdown_path(Path::new(&entry.path)) {
            let relative = to_relative_path(&entry.path, vault);
            push_unique_relative_path(&mut paths, relative);
        }
    }
    paths
}

fn is_markdown_path(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
}

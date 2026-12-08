//! Wikilink rewriting for note renames: every `[[Old]]`, `[[Old#Heading]]` and
//! `[[Old|label]]` across the vault points at the new target.

use regex::Regex;
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

use super::path_identity::vault_relative_markdown_stem;
use crate::frontmatter::extract_frontmatter_title;

#[derive(Debug, Default)]
pub(super) struct WikilinkUpdateSummary {
    pub(super) updated_files: usize,
    pub(super) failed_updates: usize,
}

/// Build a regex that matches wiki links referencing any of the provided targets,
/// with an optional `#Heading` fragment and an optional `|label`.
fn build_wikilink_pattern(targets: &[&str]) -> Option<Regex> {
    let escaped_targets: Vec<String> = targets
        .iter()
        .filter(|target| !target.is_empty())
        .map(|target| regex::escape(target))
        .collect();
    if escaped_targets.is_empty() {
        return None;
    }
    let pattern_str = format!(
        r"\[\[(?P<target>{})(?P<heading>#[^\]|]*)?(?P<label>\|[^\]]*?)?\]\]",
        escaped_targets.join("|")
    );
    Regex::new(&pattern_str).ok()
}

/// Check if a path is a vault markdown file eligible for wikilink replacement.
fn is_replaceable_md_file(path: &Path, exclude: &Path) -> bool {
    path.is_file() && path != exclude && path.extension().is_some_and(|ext| ext == "md")
}

/// Lowercased link targets (title, path stem, filename stem) of every vault
/// note whose target contains `#`.
fn collect_hash_note_targets(vault_path: &Path) -> HashSet<String> {
    let mut targets = HashSet::new();
    for path in collect_md_files(vault_path, Path::new("")) {
        let path_stem = vault_relative_markdown_stem(&path, vault_path);
        let filename_stem = path_stem
            .rsplit('/')
            .next()
            .unwrap_or(&path_stem)
            .to_string();
        let title = read_note_title(&path).unwrap_or_default();
        let candidates = [title, filename_stem, path_stem];
        targets.extend(
            candidates
                .into_iter()
                .filter(|target| target.contains('#'))
                .map(|target| target.to_lowercase()),
        );
    }
    targets
}

fn read_note_title(path: &Path) -> Option<String> {
    let content = fs::read_to_string(path).ok()?;
    let filename = path.file_name()?.to_string_lossy();
    let fm_title = extract_frontmatter_title(&content);
    Some(super::extract_title(
        fm_title.as_deref(),
        &content,
        &filename,
    ))
}

/// Where a `#` inside a heading fragment could end another note's title.
fn heading_split_points(heading: &str) -> impl Iterator<Item = usize> + '_ {
    let inner_hashes = heading.match_indices('#').skip(1).map(|(index, _)| index);
    inner_hashes.chain(std::iter::once(heading.len()))
}

/// Rewrites the wikilinks of one rename. A `#` that belongs to another note's
/// title wins over a heading, as in the editor: renaming `C` keeps `[[C# Notes]]`.
struct WikilinkRewrite<'a> {
    re: Regex,
    new_target: &'a str,
    vault_path: &'a Path,
    hash_note_targets: std::cell::OnceCell<HashSet<String>>,
}

impl<'a> WikilinkRewrite<'a> {
    fn new(vault_path: &'a Path, old_targets: &[&str], new_target: &'a str) -> Option<Self> {
        Some(Self {
            re: build_wikilink_pattern(old_targets)?,
            new_target,
            vault_path,
            hash_note_targets: std::cell::OnceCell::new(),
        })
    }

    fn links_another_note(&self, target: &str, heading: &str) -> bool {
        if heading.is_empty() {
            return false;
        }
        let known = self
            .hash_note_targets
            .get_or_init(|| collect_hash_note_targets(self.vault_path));
        heading_split_points(heading)
            .any(|end| known.contains(&format!("{target}{}", &heading[..end]).to_lowercase()))
    }

    fn rewrite_link(&self, caps: &regex::Captures) -> String {
        let heading = caps.name("heading").map_or("", |m| m.as_str());
        if self.links_another_note(&caps["target"], heading) {
            return caps[0].to_string();
        }
        let label = caps.name("label").map_or("", |m| m.as_str());
        format!("[[{}{heading}{label}]]", self.new_target)
    }

    /// Replace wikilink references in a single file's content. Returns updated content if changed.
    fn apply(&self, content: &str) -> Option<String> {
        if !self.re.is_match(content) {
            return None;
        }
        let replaced = self
            .re
            .replace_all(content, |caps: &regex::Captures| self.rewrite_link(caps));
        (replaced != content).then(|| replaced.into_owned())
    }
}

/// Collect all .md file paths in vault eligible for wikilink replacement.
/// Symlinked folders are followed, but each file is listed once by its real
/// path and only when that path is inside the vault, so a rename never writes
/// outside it.
fn collect_md_files(vault_path: &Path, exclude: &Path) -> Vec<std::path::PathBuf> {
    let Ok(vault_root) = vault_path.canonicalize() else {
        return Vec::new();
    };
    let excluded = exclude.canonicalize().ok();
    let mut seen = HashSet::new();
    WalkDir::new(vault_path)
        .follow_links(true)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter_map(|e| e.path().canonicalize().ok())
        .filter(|p| p.starts_with(&vault_root) && excluded.as_deref() != Some(p.as_path()))
        .filter(|p| is_replaceable_md_file(p, exclude))
        .filter(|p| seen.insert(p.clone()))
        .collect()
}

fn unique_wikilink_targets(targets: Vec<&str>) -> Vec<&str> {
    let mut seen = HashSet::new();
    targets
        .into_iter()
        .filter(|target| !target.is_empty())
        .filter(|target| seen.insert(*target))
        .collect()
}

pub(super) fn collect_legacy_wikilink_targets<'a>(
    old_title: &'a str,
    old_path_stem: &'a str,
) -> Vec<&'a str> {
    let old_filename_stem = old_path_stem.rsplit('/').next().unwrap_or(old_path_stem);
    unique_wikilink_targets(vec![old_title, old_path_stem, old_filename_stem])
}

/// Replace wiki link references across all vault markdown files.
pub(super) fn update_wikilinks_in_vault(
    vault_path: &Path,
    old_targets: &[&str],
    new_target: &str,
    exclude_path: &Path,
) -> WikilinkUpdateSummary {
    let Some(rewrite) = WikilinkRewrite::new(vault_path, old_targets, new_target) else {
        return WikilinkUpdateSummary::default();
    };
    replace_wikilinks_in_files(collect_md_files(vault_path, exclude_path), &rewrite)
}

fn replace_wikilinks_in_files(
    files: Vec<std::path::PathBuf>,
    rewrite: &WikilinkRewrite<'_>,
) -> WikilinkUpdateSummary {
    let mut summary = WikilinkUpdateSummary::default();
    for path in files.iter() {
        match rewrite_wikilinks_in_file(path, rewrite) {
            Ok(true) => summary.updated_files += 1,
            Ok(false) => {}
            Err(_) => summary.failed_updates += 1,
        }
    }
    summary
}

fn rewrite_wikilinks_in_file(path: &Path, rewrite: &WikilinkRewrite<'_>) -> Result<bool, String> {
    let content = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;

    let Some(new_content) = rewrite.apply(&content) else {
        return Ok(false);
    };

    fs::write(path, &new_content)
        .map(|_| true)
        .map_err(|e| format!("Failed to write {}: {}", path.display(), e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::TempDir;

    fn create_test_file(dir: &Path, name: impl AsRef<Path>, content: impl AsRef<[u8]>) {
        let file_path = dir.join(name);
        if let Some(parent) = file_path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        let mut file = fs::File::create(file_path).unwrap();
        file.write_all(content.as_ref()).unwrap();
    }

    #[test]
    fn test_replace_wikilinks_in_content_keeps_heading_fragments() {
        let dir = TempDir::new().unwrap();
        let rewrite = WikilinkRewrite::new(dir.path(), &["Old Note"], "note/new-note").unwrap();
        let content = "See [[Old Note#Setup]], [[Old Note#Setup|the setup]] and [[Old Note]].\n";

        let updated = rewrite.apply(content).unwrap();

        assert_eq!(
            updated,
            "See [[note/new-note#Setup]], [[note/new-note#Setup|the setup]] and [[note/new-note]].\n"
        );
    }

    #[test]
    fn test_replace_wikilinks_in_files_reports_failed_updates() {
        let dir = TempDir::new().unwrap();
        let vault = dir.path();
        create_test_file(vault, "note/ref.md", "See [[Old Note]] for details.\n");

        let rewrite = WikilinkRewrite::new(vault, &["Old Note"], "note/new-note").unwrap();
        let summary = replace_wikilinks_in_files(
            vec![vault.join("note/ref.md"), vault.join("note/missing.md")],
            &rewrite,
        );

        assert_eq!(summary.updated_files, 1);
        assert_eq!(summary.failed_updates, 1);
    }

    #[cfg(unix)]
    #[test]
    fn test_update_wikilinks_in_vault_skips_files_outside_the_vault() {
        let dir = TempDir::new().unwrap();
        let vault = dir.path().join("vault");
        let outside = dir.path().join("outside");
        create_test_file(&vault, "inside/ref.md", "[[Old Note]]\n");
        create_test_file(&outside, "ref.md", "[[Old Note]]\n");
        std::os::unix::fs::symlink(&outside, vault.join("linked")).unwrap();
        std::os::unix::fs::symlink(vault.join("inside"), vault.join("alias")).unwrap();

        let summary = update_wikilinks_in_vault(&vault, &["Old Note"], "new-note", Path::new(""));

        assert_eq!(summary.updated_files, 1);
        assert_eq!(
            fs::read_to_string(vault.join("inside/ref.md")).unwrap(),
            "[[new-note]]\n"
        );
        assert_eq!(
            fs::read_to_string(outside.join("ref.md")).unwrap(),
            "[[Old Note]]\n"
        );
    }
}

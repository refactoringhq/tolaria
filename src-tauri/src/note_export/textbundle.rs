//! Writes a note as a Textbundle: `text.md`, `info.json` and an `assets/` folder
//! with every image the note shows (<http://textbundle.org/spec/>).

use super::images::{read_image_bytes, resolve_image_path};
use super::inline::{image_pattern, unwrap_image_src};
use super::{NoteExport, NoteLocation};
use regex::Captures;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

const INFO_JSON: &str = r#"{
  "version": 2,
  "type": "net.daringfireball.markdown",
  "transient": false,
  "creatorIdentifier": "md.tolaria"
}
"#;

/// Writes the bundle folder at `output_path` (adding `.textbundle` when missing)
/// and returns the path written. An older Textbundle at that path is replaced;
/// any other file or folder there is left alone.
pub fn write_textbundle(export: NoteExport<'_>) -> Result<PathBuf, String> {
    let bundle_path = super::with_extension(export.output_path, "textbundle");
    ensure_replaceable(&bundle_path)?;
    let parent = bundle_path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let staging = tempfile::Builder::new()
        .prefix(".tolaria-textbundle-")
        .tempdir_in(parent)
        .map_err(|error| format!("Could not write the Textbundle: {error}"))?;
    fill_bundle(staging.path(), export.location, export.markdown)?;
    replace_bundle(staging.keep(), &bundle_path)?;
    Ok(bundle_path)
}

/// The only entries a Textbundle written by an app has at its top level.
const BUNDLE_ENTRIES: [&str; 4] = ["info.json", "text.md", "text.markdown", "assets"];

/// A real folder (not a link) holding a Textbundle `info.json` and nothing but
/// Textbundle entries: the only kind of folder an export may replace.
fn is_textbundle_folder(path: &Path) -> bool {
    let is_real_folder = fs::symlink_metadata(path).is_ok_and(|metadata| metadata.is_dir());
    is_real_folder && has_textbundle_info(path) && has_only_bundle_entries(path)
}

fn has_textbundle_info(path: &Path) -> bool {
    fs::read_to_string(path.join("info.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .is_some_and(|info| info.get("version").is_some())
}

fn has_only_bundle_entries(path: &Path) -> bool {
    let Ok(entries) = fs::read_dir(path) else {
        return false;
    };
    entries.into_iter().all(|entry| {
        entry.is_ok_and(|entry| BUNDLE_ENTRIES.iter().any(|name| entry.file_name() == *name))
    })
}

fn ensure_replaceable(bundle_path: &Path) -> Result<(), String> {
    if !bundle_path.exists() || is_textbundle_folder(bundle_path) {
        return Ok(());
    }
    Err(format!(
        "{} already exists and is not a Textbundle",
        bundle_path.display()
    ))
}

fn replace_bundle(staged: PathBuf, bundle_path: &Path) -> Result<(), String> {
    let result =
        remove_previous_bundle(bundle_path).and_then(|()| fs::rename(&staged, bundle_path));
    result.map_err(|error| {
        let _ = fs::remove_dir_all(&staged);
        format!("Could not write the Textbundle: {error}")
    })
}

fn remove_previous_bundle(bundle_path: &Path) -> std::io::Result<()> {
    if is_textbundle_folder(bundle_path) {
        fs::remove_dir_all(bundle_path)?;
    }
    Ok(())
}

fn fill_bundle(folder: &Path, location: NoteLocation<'_>, markdown: &str) -> Result<(), String> {
    let assets = folder.join("assets");
    let mut copier = AssetCopier {
        location,
        assets: &assets,
        by_source: HashMap::new(),
        names: HashSet::new(),
    };
    let text =
        image_pattern().replace_all(markdown, |captures: &Captures<'_>| copier.rewrite(captures));
    let write = |name: &str, contents: &str| fs::write(folder.join(name), contents);
    write("text.md", &text)
        .and_then(|()| write("info.json", INFO_JSON))
        .map_err(|error| format!("Could not write the Textbundle: {error}"))
}

/// Copies each linked image into `assets/` once and points the link at the copy.
struct AssetCopier<'a> {
    location: NoteLocation<'a>,
    assets: &'a Path,
    by_source: HashMap<PathBuf, String>,
    names: HashSet<String>,
}

impl AssetCopier<'_> {
    fn rewrite(&mut self, captures: &Captures<'_>) -> String {
        let original = captures[0].to_string();
        let src = unwrap_image_src(&captures["src"]);
        let Some(asset_name) = self.copy(src) else {
            return original;
        };
        format!(
            "![{}](assets/{}{})",
            &captures["alt"],
            encode_path_segment(&asset_name),
            &captures["title"]
        )
    }

    fn copy(&mut self, src: &str) -> Option<String> {
        let source = resolve_image_path(self.location, src)?;
        if let Some(name) = self.by_source.get(&source) {
            return Some(name.clone());
        }
        let name = self.unique_name(&source);
        let bytes = read_image_bytes(&source)?;
        fs::create_dir_all(self.assets).ok()?;
        let target = self.assets.join(&name);
        if fs::write(&target, bytes).is_err() {
            let _ = fs::remove_file(&target);
            return None;
        }
        self.names.insert(name.clone());
        self.by_source.insert(source, name.clone());
        Some(name)
    }

    fn unique_name(&self, source: &Path) -> String {
        let stem = source
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("image");
        let extension = source
            .extension()
            .and_then(|value| value.to_str())
            .map(|value| format!(".{value}"))
            .unwrap_or_default();
        let first = format!("{stem}{extension}");
        if self.names.contains(&first) {
            return self.numbered_name(stem, &extension);
        }
        first
    }

    fn numbered_name(&self, stem: &str, extension: &str) -> String {
        (2..)
            .map(|count| format!("{stem}-{count}{extension}"))
            .find(|candidate| !self.names.contains(candidate))
            .unwrap_or_else(|| format!("{stem}{extension}"))
    }
}

fn encode_path_segment(name: &str) -> String {
    name.replace('%', "%25")
        .replace(' ', "%20")
        .replace('(', "%28")
        .replace(')', "%29")
}

//! Note export to formats other apps open: a Word document (`.docx`) and a
//! Textbundle (`.textbundle`). The note's Markdown is read, never written.

mod blocks;
mod docx;
mod docx_parts;
mod images;
mod inline;
mod textbundle;

#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

pub use docx::write_docx;
pub use textbundle::write_textbundle;

/// Where the note lives, so its image links can be resolved inside the vault.
#[derive(Debug, Clone, Copy)]
pub struct NoteLocation<'a> {
    pub vault_root: &'a Path,
    pub note_path: &'a Path,
}

/// The note to export and the file the user chose for it.
#[derive(Debug, Clone, Copy)]
pub struct NoteExport<'a> {
    pub location: NoteLocation<'a>,
    pub markdown: &'a str,
    pub output_path: &'a Path,
}

/// Returns the output path with the extension the format needs.
pub fn with_extension(output_path: &Path, extension: &str) -> PathBuf {
    let has_extension = output_path
        .extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case(extension));
    if has_extension {
        return output_path.to_path_buf();
    }
    let mut raw = output_path.as_os_str().to_os_string();
    raw.push(".");
    raw.push(extension);
    PathBuf::from(raw)
}

/// The Markdown body without its YAML frontmatter block.
pub(crate) fn markdown_body(markdown: &str) -> &str {
    let Some(rest) = markdown
        .strip_prefix("---\n")
        .or_else(|| markdown.strip_prefix("---\r\n"))
    else {
        return markdown;
    };
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        offset += line.len();
        if line.trim_end() == "---" {
            return &rest[offset..];
        }
    }
    markdown
}

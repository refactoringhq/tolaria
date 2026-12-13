use super::*;

pub(super) struct MarkdownResolution<'a> {
    source: &'a Path,
    vault_root: &'a Path,
    canonical_root: &'a Path,
}

pub(super) fn markdown_destination_path(
    destination: TextSlice<'_>,
    angle_bracketed: bool,
) -> Option<(String, bool)> {
    let raw = destination.as_str();
    let path = if angle_bracketed {
        raw
    } else {
        raw.char_indices()
            .find(|(index, character)| matches!(character, '#' | '?') && !is_escaped(raw, *index))
            .map_or(raw, |(index, _)| &raw[..index])
    };
    if is_external_markdown_target(path) {
        return None;
    }
    let unescaped_path = unescape_markdown_path(path);
    let decoded_path = percent_encoding::percent_decode_str(&unescaped_path)
        .decode_utf8()
        .ok()?
        .into_owned();
    Some((decoded_path, path.starts_with('/')))
}

impl<'a> MarkdownResolution<'a> {
    pub(super) fn new(source: &'a Path, vault_root: &'a Path, canonical_root: &'a Path) -> Self {
        Self {
            source,
            vault_root,
            canonical_root,
        }
    }

    pub(super) fn note_candidate(
        &self,
        path: &str,
        is_root_relative: bool,
    ) -> Option<std::path::PathBuf> {
        markdown_candidate(path, is_root_relative, self.source, self.vault_root)
            .and_then(|candidate| candidate.canonicalize().ok())
            .filter(|target| is_vault_markdown_file(target, self.canonical_root))
    }

    pub(super) fn angle_fragment_target(
        &self,
        destination: TextSlice<'_>,
    ) -> Option<std::path::PathBuf> {
        let (path, is_root_relative) = markdown_destination_path(destination, false)?;
        self.note_candidate(&path, is_root_relative)
    }
}

fn is_escaped(text: &str, index: usize) -> bool {
    text[..index]
        .bytes()
        .rev()
        .take_while(|byte| *byte == b'\\')
        .count()
        % 2
        == 1
}

fn unescape_markdown_path(path: &str) -> String {
    let mut unescaped = String::with_capacity(path.len());
    let mut characters = path.chars();
    while let Some(character) = characters.next() {
        if character != '\\' {
            unescaped.push(character);
            continue;
        }
        if let Some(next) = characters.next() {
            append_markdown_escape(&mut unescaped, next);
        } else {
            unescaped.push('\\');
        }
    }
    unescaped
}

fn append_markdown_escape(path: &mut String, character: char) {
    if "\\`*_{}[]<>()#+-.!|?".contains(character) {
        path.push(character);
    } else {
        path.push('\\');
        path.push(character);
    }
}

fn markdown_candidate(
    path: &str,
    root_relative: bool,
    source: &Path,
    root: &Path,
) -> Option<std::path::PathBuf> {
    // A leading slash is Tolaria's vault-root-relative Markdown syntax. If it
    // also names a real absolute filesystem path outside the vault, treat it
    // as absolute instead of silently mapping it to an unrelated vault note.
    if root_relative
        && Path::new(path)
            .canonicalize()
            .is_ok_and(|absolute| !absolute.starts_with(root))
    {
        return None;
    }
    let relative = path.trim_start_matches('/');
    let base = if root_relative {
        root
    } else {
        source.parent()?
    };
    Some(base.join(relative))
}

fn is_vault_markdown_file(target: &Path, root: &Path) -> bool {
    target.starts_with(root)
        && target.is_file()
        && target
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("md"))
}

fn is_external_markdown_target(path: &str) -> bool {
    path.is_empty()
        || path.starts_with("//")
        || is_windows_drive_absolute_path(path)
        || has_markdown_uri_scheme(path)
}

fn is_windows_drive_absolute_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\')
}

fn has_markdown_uri_scheme(path: &str) -> bool {
    let first_segment = path.split('/').next().unwrap_or_default();
    let Some((scheme, _)) = first_segment.split_once(':') else {
        return false;
    };
    let mut characters = scheme.chars();
    characters
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic())
        && characters.all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '+' | '-' | '.')
        })
}

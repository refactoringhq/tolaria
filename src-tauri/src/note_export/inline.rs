//! Inline Markdown: styled text runs and image references.

use regex::{Captures, Regex};
use std::sync::OnceLock;

/// A Markdown image reference: `![alt](src)`.
pub(crate) fn image_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(r#"!\[(?P<alt>[^\]]*)\]\((?P<src><[^>]+>|[^)\s]+)(?P<title>[^)]*)\)"#)
            .expect("image pattern compiles")
    })
}

fn inline_pattern() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(concat!(
            r#"(?P<image>!\[(?P<alt>[^\]]*)\]\((?P<src><[^>]+>|[^)\s]+)[^)]*\))"#,
            r#"|\[\[(?P<target>[^\]|]+)(?:\|(?P<alias>[^\]]+))?\]\]"#,
            r#"|\[(?P<label>[^\]]+)\]\([^)]*\)"#,
            r#"|`(?P<code>[^`]+)`"#,
            r#"|\*\*(?P<bold>[^*]+)\*\*|__(?P<bold_alt>[^_]+)__"#,
            r#"|\*(?P<italic>[^*\s][^*]*)\*"#,
            r#"|~~(?P<strike>[^~]+)~~"#,
        ))
        .expect("inline pattern compiles")
    })
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RunStyle {
    pub bold: bool,
    pub italic: bool,
    pub code: bool,
    pub strike: bool,
}

/// Text that shares one style.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TextRun {
    pub text: String,
    pub style: RunStyle,
}

/// An image link: what it shows and where the file is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImageRef {
    pub alt: String,
    pub src: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Inline {
    Text(TextRun),
    Image(ImageRef),
}

/// Splits one block of text into styled runs and images, in order.
pub fn read_inline(text: &str) -> Vec<Inline> {
    let mut runs = Vec::new();
    let mut cursor = 0;
    for captures in inline_pattern().captures_iter(text) {
        let whole = captures.get(0).expect("match has a whole group");
        push_plain(&mut runs, &text[cursor..whole.start()]);
        runs.push(inline_from(&captures));
        cursor = whole.end();
    }
    push_plain(&mut runs, &text[cursor..]);
    runs
}

/// The image path without the optional `<…>` wrapper Markdown allows.
pub(crate) fn unwrap_image_src(raw: &str) -> &str {
    raw.strip_prefix('<')
        .and_then(|value| value.strip_suffix('>'))
        .unwrap_or(raw)
}

fn push_plain(runs: &mut Vec<Inline>, text: &str) {
    if !text.is_empty() {
        runs.push(styled(text, RunStyle::default()));
    }
}

fn styled(text: &str, style: RunStyle) -> Inline {
    Inline::Text(TextRun {
        text: unescape(text),
        style,
    })
}

/// Removes Markdown backslash escapes: `\*` is `*`, `\\` is one backslash.
fn unescape(text: &str) -> String {
    let mut output = String::with_capacity(text.len());
    let mut characters = text.chars().peekable();
    while let Some(character) = characters.next() {
        let escaped =
            character == '\\' && characters.peek().is_some_and(char::is_ascii_punctuation);
        let literal = if escaped {
            characters.next()
        } else {
            Some(character)
        };
        output.extend(literal);
    }
    output
}

fn group<'a>(captures: &Captures<'a>, name: &str) -> Option<&'a str> {
    captures.name(name).map(|value| value.as_str())
}

fn inline_from(captures: &Captures<'_>) -> Inline {
    if group(captures, "image").is_some() {
        return Inline::Image(ImageRef {
            alt: group(captures, "alt").unwrap_or_default().to_string(),
            src: unwrap_image_src(group(captures, "src").unwrap_or_default()).to_string(),
        });
    }
    let (text, style) = styled_group(captures);
    styled(text, style)
}

fn styled_group<'a>(captures: &Captures<'a>) -> (&'a str, RunStyle) {
    let plain = RunStyle::default();
    let candidates = [
        ("alias", plain),
        ("target", plain),
        ("label", plain),
        (
            "code",
            RunStyle {
                code: true,
                ..plain
            },
        ),
        (
            "bold",
            RunStyle {
                bold: true,
                ..plain
            },
        ),
        (
            "bold_alt",
            RunStyle {
                bold: true,
                ..plain
            },
        ),
        (
            "italic",
            RunStyle {
                italic: true,
                ..plain
            },
        ),
        (
            "strike",
            RunStyle {
                strike: true,
                ..plain
            },
        ),
    ];
    candidates
        .into_iter()
        .find_map(|(name, style)| group(captures, name).map(|text| (text, style)))
        .unwrap_or(("", plain))
}

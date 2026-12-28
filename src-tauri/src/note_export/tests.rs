use super::blocks::{read_blocks, Block};
use super::images::{image_info, read_bounded, resolve_image_path, ImageFormat, PixelSize};
use super::inline::{read_inline, ImageRef, Inline, RunStyle, TextRun};
use super::{
    markdown_body, with_extension, write_docx, write_textbundle, NoteExport, NoteLocation,
};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

/// A 2×1 PNG header: enough for the size reader and for Word.
fn png_bytes(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
    bytes.extend_from_slice(&width.to_be_bytes());
    bytes.extend_from_slice(&height.to_be_bytes());
    bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    bytes
}

const NOTE: &str = "---\ntype: Note\n---\n\n# Reference\n\nA paragraph with **bold** text.\n\n![Diagram](attachments/diagram.png)\n";

struct Fixture {
    vault: tempfile::TempDir,
    output: tempfile::TempDir,
}

impl Fixture {
    fn new() -> Self {
        let vault = tempfile::tempdir().unwrap();
        fs::create_dir_all(vault.path().join("attachments")).unwrap();
        fs::write(
            vault.path().join("attachments/diagram.png"),
            png_bytes(2, 1),
        )
        .unwrap();
        fs::write(vault.path().join("note.md"), NOTE).unwrap();
        Fixture {
            vault,
            output: tempfile::tempdir().unwrap(),
        }
    }

    fn note_path(&self) -> PathBuf {
        self.vault.path().join("note.md")
    }

    fn export<'a>(&'a self, note_path: &'a Path, output: &'a Path) -> NoteExport<'a> {
        NoteExport {
            location: NoteLocation {
                vault_root: self.vault.path(),
                note_path,
            },
            markdown: NOTE,
            output_path: output,
        }
    }
}

fn zip_entry(path: &Path, name: &str) -> Vec<u8> {
    let mut archive = zip::ZipArchive::new(fs::File::open(path).unwrap()).unwrap();
    let mut entry = archive.by_name(name).unwrap();
    let mut bytes = Vec::new();
    entry.read_to_end(&mut bytes).unwrap();
    bytes
}

#[test]
fn word_export_contains_the_heading_paragraph_and_image() {
    let fixture = Fixture::new();
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Reference");
    let written = write_docx(fixture.export(&note_path, &output)).unwrap();

    assert_eq!(written, fixture.output.path().join("Reference.docx"));
    let document = String::from_utf8(zip_entry(&written, "word/document.xml")).unwrap();
    assert!(document.contains(r#"<w:pStyle w:val="Heading1"/>"#));
    assert!(document.contains(">Reference</w:t>"));
    assert!(document.contains(">A paragraph with </w:t>"));
    assert!(document.contains("<w:b/>"));
    assert!(document.contains(r#"r:embed="rIdImage1""#));
    assert!(!document.contains("type: Note"));
    assert_eq!(
        zip_entry(&written, "word/media/image1.png"),
        png_bytes(2, 1)
    );
    let rels = String::from_utf8(zip_entry(&written, "word/_rels/document.xml.rels")).unwrap();
    assert!(rels.contains(r#"Target="media/image1.png""#));
    assert_eq!(fs::read_to_string(&note_path).unwrap(), NOTE);
}

#[test]
fn word_export_keeps_a_missing_image_as_its_alt_text() {
    let fixture = Fixture::new();
    fs::remove_file(fixture.vault.path().join("attachments/diagram.png")).unwrap();
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Reference.docx");
    let written = write_docx(fixture.export(&note_path, &output)).unwrap();
    let document = String::from_utf8(zip_entry(&written, "word/document.xml")).unwrap();
    assert!(document.contains("[Diagram]"));
    assert!(!document.contains("<w:drawing>"));
}

#[test]
fn textbundle_export_contains_the_markdown_and_the_image() {
    let fixture = Fixture::new();
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Reference");
    let written = write_textbundle(fixture.export(&note_path, &output)).unwrap();

    assert_eq!(written, fixture.output.path().join("Reference.textbundle"));
    let text = fs::read_to_string(written.join("text.md")).unwrap();
    assert_eq!(
        text,
        NOTE.replace("attachments/diagram.png", "assets/diagram.png")
    );
    assert_eq!(
        fs::read(written.join("assets/diagram.png")).unwrap(),
        png_bytes(2, 1)
    );
    let info: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(written.join("info.json")).unwrap()).unwrap();
    assert_eq!(info["version"], 2);
    assert_eq!(fs::read_to_string(&note_path).unwrap(), NOTE);
}

#[test]
fn textbundle_export_replaces_an_older_bundle_but_not_other_folders() {
    let fixture = Fixture::new();
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Reference.textbundle");
    write_textbundle(fixture.export(&note_path, &output)).unwrap();
    fs::write(output.join("assets/stale.png"), "old").unwrap();
    write_textbundle(fixture.export(&note_path, &output)).unwrap();
    assert!(!output.join("assets/stale.png").exists());
    assert!(output.join("assets/diagram.png").exists());

    for (folder_name, extra_file) in [
        ("Photos.textbundle", "keep.txt"),
        ("Lookalike.textbundle", "info.json"),
    ] {
        let folder = fixture.output.path().join(folder_name);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("info.json"), r#"{"version": 2}"#).unwrap();
        fs::write(folder.join(extra_file), "mine").unwrap();
        fs::write(folder.join("notes.txt"), "mine").unwrap();
        assert!(write_textbundle(fixture.export(&note_path, &folder)).is_err());
        assert_eq!(
            fs::read_to_string(folder.join("notes.txt")).unwrap(),
            "mine"
        );
    }
}

#[test]
fn textbundle_export_names_two_images_with_the_same_filename_apart() {
    let fixture = Fixture::new();
    fs::create_dir_all(fixture.vault.path().join("other")).unwrap();
    fs::write(
        fixture.vault.path().join("other/diagram.png"),
        png_bytes(3, 3),
    )
    .unwrap();
    let markdown =
        "![a](attachments/diagram.png) ![b](other/diagram.png) ![c](<attachments/diagram.png>)";
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Two");
    let export = NoteExport {
        markdown,
        ..fixture.export(&note_path, &output)
    };
    let written = write_textbundle(export).unwrap();
    let text = fs::read_to_string(written.join("text.md")).unwrap();
    assert_eq!(
        text,
        "![a](assets/diagram.png) ![b](assets/diagram-2.png) ![c](assets/diagram.png)"
    );
}

#[test]
fn images_outside_the_vault_and_remote_images_are_not_resolved() {
    let fixture = Fixture::new();
    let outside = fixture.output.path().join("secret.png");
    fs::write(&outside, png_bytes(1, 1)).unwrap();
    let note_path = fixture.note_path();
    let location = NoteLocation {
        vault_root: fixture.vault.path(),
        note_path: &note_path,
    };
    assert!(resolve_image_path(location, &outside.to_string_lossy()).is_none());
    assert!(resolve_image_path(location, "../secret.png").is_none());
    assert!(resolve_image_path(location, "https://example.com/a.png").is_none());
    assert!(resolve_image_path(location, "/attachments/diagram.png").is_some());
    assert!(resolve_image_path(location, "./attachments/diagram.png").is_some());
}

#[test]
fn images_over_the_size_limit_are_not_read() {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().join("big.png");
    fs::write(&path, png_bytes(1, 1)).unwrap();
    let size = png_bytes(1, 1).len() as u64;
    assert_eq!(read_bounded(&path, size), Some(png_bytes(1, 1)));
    assert_eq!(read_bounded(&path, size - 1), None);
}

#[test]
fn reads_png_gif_and_jpeg_sizes() {
    assert_eq!(
        image_info(&png_bytes(640, 480)),
        Some((
            ImageFormat::Png,
            PixelSize {
                width: 640,
                height: 480
            }
        ))
    );
    let gif = [b"GIF89a".as_slice(), &[0x20, 0x00, 0x10, 0x00]].concat();
    assert_eq!(
        image_info(&gif),
        Some((
            ImageFormat::Gif,
            PixelSize {
                width: 32,
                height: 16
            }
        ))
    );
    let jpeg = [
        0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x04, 0x00, 0x00, 0xFF, 0xC0, 0x00, 0x11, 0x08, 0x00, 0x30,
        0x00, 0x40,
    ];
    assert_eq!(
        image_info(&jpeg),
        Some((
            ImageFormat::Jpeg,
            PixelSize {
                width: 64,
                height: 48
            }
        ))
    );
    assert_eq!(image_info(b"<svg/>"), None);
}

#[test]
fn reads_markdown_blocks() {
    let body = "## Plan\n\nline one\nline two\n\n- [ ] task\n  2. step\n> quoted\n\n```rust\nfn main() {}\n```\n---\n| a | b |\n";
    assert_eq!(
        read_blocks(body),
        vec![
            Block::Heading {
                level: 2,
                text: "Plan".into()
            },
            Block::Paragraph("line one line two".into()),
            Block::ListItem {
                marker: "•".into(),
                depth: 0,
                text: "☐ task".into()
            },
            Block::ListItem {
                marker: "2.".into(),
                depth: 1,
                text: "step".into()
            },
            Block::Quote("quoted".into()),
            Block::Code(vec!["fn main() {}".into()]),
            Block::Rule,
            Block::Code(vec!["| a | b |".into()]),
        ]
    );
}

fn text(text: &str, style: RunStyle) -> Inline {
    Inline::Text(TextRun {
        text: text.into(),
        style,
    })
}

#[test]
fn reads_inline_styles_links_and_images() {
    let plain = RunStyle::default();
    let runs = read_inline(
        r"See [[Target|alias]], [site](https://x.y), `code`, *it* and ![pic](a%20b.png) \*",
    );
    assert_eq!(
        runs,
        vec![
            text("See ", plain),
            text("alias", plain),
            text(", ", plain),
            text("site", plain),
            text(", ", plain),
            text(
                "code",
                RunStyle {
                    code: true,
                    ..plain
                }
            ),
            text(", ", plain),
            text(
                "it",
                RunStyle {
                    italic: true,
                    ..plain
                }
            ),
            text(" and ", plain),
            Inline::Image(ImageRef {
                alt: "pic".into(),
                src: "a%20b.png".into()
            }),
            text(" *", plain),
        ]
    );
}

#[test]
fn keeps_literal_backslashes_and_drops_characters_xml_cannot_carry() {
    let runs = read_inline(r"C:\Users \\ done \_");
    assert_eq!(runs, vec![text(r"C:\Users \ done _", RunStyle::default())]);
    assert_eq!(
        super::docx_parts::xml_escape("a\u{1}b\u{FFFE}c<\u{1F600}"),
        "abc&lt;\u{1F600}"
    );
}

#[test]
fn strips_frontmatter_and_adds_missing_extensions() {
    assert_eq!(markdown_body("---\na: 1\n---\n# T\n"), "# T\n");
    assert_eq!(markdown_body("# No frontmatter\n"), "# No frontmatter\n");
    assert_eq!(markdown_body("---\nunterminated\n"), "---\nunterminated\n");
    assert_eq!(
        with_extension(Path::new("/tmp/a"), "docx"),
        PathBuf::from("/tmp/a.docx")
    );
    assert_eq!(
        with_extension(Path::new("/tmp/a.DOCX"), "docx"),
        PathBuf::from("/tmp/a.DOCX")
    );
}

/// Markup the rich test note must produce, one fragment per feature.
const RICH_DOCUMENT_FRAGMENTS: [&str; 9] = [
    r#"<w:pStyle w:val="ListParagraph"/><w:ind w:left="720" w:hanging="360"/>"#,
    r#"<w:ind w:left="1080" w:hanging="360"/>"#,
    ">•</w:t><w:tab/>",
    r#"<w:pStyle w:val="Quote"/>"#,
    r#"<w:pStyle w:val="Code"/>"#,
    ">let a = 1;</w:t>",
    "<w:pBdr>",
    "[missing.svg]",
    // 1200 px is wider than the page, so the picture is scaled to the text width.
    r#"<wp:extent cx="5731510" cy="2865755"/>"#,
];

#[test]
fn word_export_styles_lists_quotes_code_and_rules() {
    let fixture = Fixture::new();
    fs::write(
        fixture.vault.path().join("attachments/wide.png"),
        png_bytes(1200, 600),
    )
    .unwrap();
    let markdown = "- first\n  1. nested\n> quoted *words*\n\n```\nlet a = 1;\n```\n\n---\n\n![](missing.svg) ![Wide](attachments/wide.png)\n";
    let note_path = fixture.note_path();
    let output = fixture.output.path().join("Rich");
    let export = NoteExport {
        markdown,
        ..fixture.export(&note_path, &output)
    };
    let written = write_docx(export).unwrap();
    let document = String::from_utf8(zip_entry(&written, "word/document.xml")).unwrap();

    let missing: Vec<&str> = RICH_DOCUMENT_FRAGMENTS
        .into_iter()
        .filter(|fragment| !document.contains(fragment))
        .collect();
    assert_eq!(missing, Vec::<&str>::new());
    let styles = String::from_utf8(zip_entry(&written, "word/styles.xml")).unwrap();
    assert!(styles.contains(r#"w:styleId="Heading6""#));
}

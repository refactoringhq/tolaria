//! Writes a note as a Word document (Office Open XML, `.docx`).

use super::blocks::{read_blocks, Block};
use super::docx_parts::{
    document_rels, image_relationship_id, styles_xml, xml_escape, CONTENT_TYPES, DOCUMENT_CLOSE,
    DOCUMENT_OPEN, PACKAGE_RELS,
};
use super::images::{image_info, read_image_bytes, resolve_image_path, PixelSize};
use super::inline::{read_inline, ImageRef, Inline, RunStyle, TextRun};
use super::{markdown_body, NoteExport, NoteLocation};
use std::fs::File;
use std::io::{Seek, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

const EMU_PER_PIXEL: u64 = 9_525;
/// 6.27 inches: the text width of an A4 page with one-inch margins.
const MAX_IMAGE_WIDTH_EMU: u64 = 5_731_510;
const LIST_INDENT_TWIPS: usize = 360;

const RULE_PARAGRAPH: &str = r#"<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr></w:pPr></w:p>"#;

/// Writes the note to `output_path` (adding `.docx` when missing) and returns
/// the path written.
pub fn write_docx(export: NoteExport<'_>) -> Result<PathBuf, String> {
    let output_path = super::with_extension(export.output_path, "docx");
    let document = DocxDocument::build(export.location, markdown_body(export.markdown));
    write_package(&output_path, &document)
        .map_err(|error| format!("Could not write the Word file: {error}"))?;
    Ok(output_path)
}

/// The Word paragraph styles `styles.xml` defines.
#[derive(Debug, Clone, Copy)]
enum ParagraphStyle {
    Normal,
    Heading(u8),
    Quote,
    Code,
    List { depth: usize },
}

impl ParagraphStyle {
    fn properties(self) -> String {
        let (id, extra) = match self {
            ParagraphStyle::Normal => ("Normal".to_string(), String::new()),
            ParagraphStyle::Heading(level) => (format!("Heading{level}"), String::new()),
            ParagraphStyle::Quote => ("Quote".to_string(), String::new()),
            ParagraphStyle::Code => ("Code".to_string(), String::new()),
            ParagraphStyle::List { depth } => ("ListParagraph".to_string(), list_indent(depth)),
        };
        format!(r#"<w:pPr><w:pStyle w:val="{id}"/>{extra}</w:pPr>"#)
    }

    fn paragraph(self, runs: &str) -> String {
        format!("<w:p>{}{runs}</w:p>", self.properties())
    }
}

fn list_indent(depth: usize) -> String {
    let left = LIST_INDENT_TWIPS * (depth + 2);
    format!(r#"<w:ind w:left="{left}" w:hanging="{LIST_INDENT_TWIPS}"/>"#)
}

struct Media {
    name: String,
    bytes: Vec<u8>,
}

struct DocxDocument<'a> {
    location: NoteLocation<'a>,
    body: String,
    media: Vec<Media>,
}

impl<'a> DocxDocument<'a> {
    fn build(location: NoteLocation<'a>, body: &str) -> Self {
        let mut document = DocxDocument {
            location,
            body: String::new(),
            media: Vec::new(),
        };
        for block in read_blocks(body) {
            document.push_block(block);
        }
        document
    }

    fn push_block(&mut self, block: Block) {
        let paragraph = match block {
            Block::Heading { level, text } => self.styled(ParagraphStyle::Heading(level), &text),
            Block::Paragraph(text) => self.styled(ParagraphStyle::Normal, &text),
            Block::Quote(text) => self.styled(ParagraphStyle::Quote, &text),
            Block::ListItem {
                marker,
                depth,
                text,
            } => self.list_item(marker, depth, &text),
            Block::Code(lines) => code_paragraphs(lines),
            Block::Rule => RULE_PARAGRAPH.to_string(),
        };
        self.body.push_str(&paragraph);
    }

    fn styled(&mut self, style: ParagraphStyle, text: &str) -> String {
        let runs = self.runs(text);
        style.paragraph(&runs)
    }

    fn list_item(&mut self, marker: String, depth: usize, text: &str) -> String {
        let marker = text_run(&TextRun {
            text: format!("{marker}\t"),
            style: RunStyle::default(),
        });
        let runs = self.runs(text);
        ParagraphStyle::List { depth }.paragraph(&format!("{marker}{runs}"))
    }

    fn runs(&mut self, text: &str) -> String {
        read_inline(text)
            .into_iter()
            .map(|inline| match inline {
                Inline::Text(run) => text_run(&run),
                Inline::Image(image) => self.image_run(&image),
            })
            .collect()
    }

    fn image_run(&mut self, image: &ImageRef) -> String {
        match self.embed_image(image) {
            Some((index, size)) => drawing_run(index, size, image),
            None => text_run(&missing_image_run(image)),
        }
    }

    fn embed_image(&mut self, image: &ImageRef) -> Option<(usize, PixelSize)> {
        let path = resolve_image_path(self.location, &image.src)?;
        let bytes = read_image_bytes(&path)?;
        let (format, size) = image_info(&bytes)?;
        let index = self.media.len();
        let name = format!("image{}.{}", index + 1, format.extension());
        self.media.push(Media { name, bytes });
        Some((index, size))
    }
}

fn code_paragraphs(lines: Vec<String>) -> String {
    lines
        .into_iter()
        .map(|text| {
            ParagraphStyle::Code.paragraph(&text_run(&TextRun {
                text,
                style: RunStyle::default(),
            }))
        })
        .collect()
}

/// An image Word cannot embed (missing, remote, SVG…) stays as its alt text.
fn missing_image_run(image: &ImageRef) -> TextRun {
    let label = if image.alt.trim().is_empty() {
        &image.src
    } else {
        &image.alt
    };
    TextRun {
        text: format!("[{label}]"),
        style: RunStyle {
            italic: true,
            ..RunStyle::default()
        },
    }
}

fn run_properties(style: RunStyle) -> String {
    let flags = [
        (style.bold, "<w:b/>"),
        (style.italic, "<w:i/>"),
        (style.strike, "<w:strike/>"),
        (
            style.code,
            r#"<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>"#,
        ),
    ];
    let inner: String = flags
        .iter()
        .filter(|(on, _)| *on)
        .map(|(_, xml)| *xml)
        .collect();
    if inner.is_empty() {
        return inner;
    }
    format!("<w:rPr>{inner}</w:rPr>")
}

fn text_run(run: &TextRun) -> String {
    let content = run
        .text
        .split('\t')
        .map(|part| format!(r#"<w:t xml:space="preserve">{}</w:t>"#, xml_escape(part)))
        .collect::<Vec<_>>()
        .join("<w:tab/>");
    format!("<w:r>{}{content}</w:r>", run_properties(run.style))
}

fn display_size(size: PixelSize) -> (u64, u64) {
    let width = u64::from(size.width) * EMU_PER_PIXEL;
    let height = u64::from(size.height) * EMU_PER_PIXEL;
    if width <= MAX_IMAGE_WIDTH_EMU {
        return (width, height);
    }
    (MAX_IMAGE_WIDTH_EMU, height * MAX_IMAGE_WIDTH_EMU / width)
}

fn drawing_run(index: usize, size: PixelSize, image: &ImageRef) -> String {
    let (cx, cy) = display_size(size);
    format!(
        concat!(
            r#"<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">"#,
            r#"<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{id}" name="Picture {id}" descr="{alt}"/>"#,
            r#"<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">"#,
            r#"<pic:pic><pic:nvPicPr><pic:cNvPr id="{id}" name="Picture {id}" descr="{alt}"/><pic:cNvPicPr/></pic:nvPicPr>"#,
            r#"<pic:blipFill><a:blip r:embed="{rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>"#,
            r#"<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>"#,
            r#"<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>"#,
            r#"</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"#,
        ),
        cx = cx,
        cy = cy,
        id = index + 1,
        alt = xml_escape(&image.alt),
        rel = image_relationship_id(index),
    )
}

/// One file inside the Word package.
struct Part<'a> {
    name: String,
    bytes: &'a [u8],
}

fn write_package(output_path: &Path, document: &DocxDocument<'_>) -> Result<(), String> {
    let media_names: Vec<String> = document
        .media
        .iter()
        .map(|media| media.name.clone())
        .collect();
    let document_xml = format!("{DOCUMENT_OPEN}{}{DOCUMENT_CLOSE}", document.body);
    let styles = styles_xml();
    let rels = document_rels(&media_names);
    let fixed = [
        ("[Content_Types].xml", CONTENT_TYPES.as_bytes()),
        ("_rels/.rels", PACKAGE_RELS.as_bytes()),
        ("word/document.xml", document_xml.as_bytes()),
        ("word/styles.xml", styles.as_bytes()),
        ("word/_rels/document.xml.rels", rels.as_bytes()),
    ];
    let fixed_parts = fixed.into_iter().map(|(name, bytes)| Part {
        name: name.to_string(),
        bytes,
    });
    let media_parts = document.media.iter().map(|media| Part {
        name: format!("word/media/{}", media.name),
        bytes: &media.bytes,
    });

    let file = File::create(output_path).map_err(|error| error.to_string())?;
    let mut zip = ZipWriter::new(file);
    for part in fixed_parts.chain(media_parts) {
        add_part(&mut zip, &part)?;
    }
    zip.finish().map_err(|error| error.to_string())?;
    Ok(())
}

fn add_part<W: Write + Seek>(zip: &mut ZipWriter<W>, part: &Part<'_>) -> Result<(), String> {
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    zip.start_file(part.name.as_str(), options)
        .map_err(|error| error.to_string())?;
    zip.write_all(part.bytes).map_err(|error| error.to_string())
}

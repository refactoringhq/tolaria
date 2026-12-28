//! Finds the image files a note links to, inside its vault, and reads their size.

use super::NoteLocation;
use percent_encoding::percent_decode_str;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

/// The largest image an export copies or embeds; bigger files stay as links.
pub const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;

/// Image formats Word can embed, and the size the picture is shown at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImageFormat {
    Png,
    Jpeg,
    Gif,
}

impl ImageFormat {
    pub fn extension(self) -> &'static str {
        match self {
            ImageFormat::Png => "png",
            ImageFormat::Jpeg => "jpeg",
            ImageFormat::Gif => "gif",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PixelSize {
    pub width: u32,
    pub height: u32,
}

/// Resolves an image link to a file inside the vault. Remote links and paths
/// that leave the vault resolve to nothing.
pub fn resolve_image_path(location: NoteLocation<'_>, src: &str) -> Option<PathBuf> {
    if is_remote(src) {
        return None;
    }
    let decoded = percent_decode_str(src).decode_utf8().ok()?;
    let relative = decoded.trim_start_matches("./");
    candidates(location, relative)
        .into_iter()
        .find_map(|candidate| inside_vault(location.vault_root, &candidate))
}

fn is_remote(src: &str) -> bool {
    let lower = src.to_ascii_lowercase();
    ["http://", "https://", "data:", "mailto:"]
        .iter()
        .any(|scheme| lower.starts_with(scheme))
}

fn candidates(location: NoteLocation<'_>, relative: &str) -> Vec<PathBuf> {
    let as_path = Path::new(relative);
    if as_path.is_absolute() {
        let vault_relative = relative.trim_start_matches(['/', '\\']);
        return vec![
            as_path.to_path_buf(),
            location.vault_root.join(vault_relative),
        ];
    }
    let note_dir = location.note_path.parent().unwrap_or(location.vault_root);
    vec![note_dir.join(relative), location.vault_root.join(relative)]
}

fn inside_vault(vault_root: &Path, candidate: &Path) -> Option<PathBuf> {
    let canonical_root = vault_root.canonicalize().ok()?;
    let canonical = candidate.canonicalize().ok()?;
    (canonical.starts_with(&canonical_root) && canonical.is_file()).then_some(canonical)
}

/// Reads an image file through a bounded reader; files over [`MAX_IMAGE_BYTES`]
/// read as nothing.
pub fn read_image_bytes(path: &Path) -> Option<Vec<u8>> {
    read_bounded(path, MAX_IMAGE_BYTES)
}

pub(crate) fn read_bounded(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)
        .ok()?
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() as u64 <= limit).then_some(bytes)
}

/// Detects PNG, JPEG and GIF data and reads its pixel size from the header.
pub fn image_info(bytes: &[u8]) -> Option<(ImageFormat, PixelSize)> {
    let header = Header(bytes);
    png_size(header)
        .map(|size| (ImageFormat::Png, size))
        .or_else(|| gif_size(header).map(|size| (ImageFormat::Gif, size)))
        .or_else(|| jpeg_size(header).map(|size| (ImageFormat::Jpeg, size)))
}

/// The leading bytes of an image file, read as fixed-width integers.
#[derive(Clone, Copy)]
struct Header<'a>(&'a [u8]);

impl Header<'_> {
    fn field<const N: usize>(self, at: usize) -> Option<[u8; N]> {
        self.0.get(at..at + N)?.try_into().ok()
    }

    fn be_u32(self, at: usize) -> Option<u32> {
        self.field::<4>(at).map(u32::from_be_bytes)
    }

    fn be_u16(self, at: usize) -> Option<u32> {
        self.field::<2>(at)
            .map(|value| u32::from(u16::from_be_bytes(value)))
    }

    fn le_u16(self, at: usize) -> Option<u32> {
        self.field::<2>(at)
            .map(|value| u32::from(u16::from_le_bytes(value)))
    }

    fn starts_with(self, prefix: &[u8]) -> bool {
        self.0.starts_with(prefix)
    }

    fn byte(self, at: usize) -> Option<u8> {
        self.0.get(at).copied()
    }
}

fn non_empty(width: u32, height: u32) -> Option<PixelSize> {
    (width > 0 && height > 0).then_some(PixelSize { width, height })
}

fn png_size(header: Header<'_>) -> Option<PixelSize> {
    if !header.starts_with(b"\x89PNG\r\n\x1a\n") {
        return None;
    }
    non_empty(header.be_u32(16)?, header.be_u32(20)?)
}

fn gif_size(header: Header<'_>) -> Option<PixelSize> {
    if !(header.starts_with(b"GIF87a") || header.starts_with(b"GIF89a")) {
        return None;
    }
    non_empty(header.le_u16(6)?, header.le_u16(8)?)
}

fn is_jpeg_frame_marker(marker: u8) -> bool {
    matches!(marker, 0xC0..=0xCF) && !matches!(marker, 0xC4 | 0xC8 | 0xCC)
}

/// A JPEG segment: either the frame header with the size, or a jump to the next segment.
enum JpegSegment {
    Frame(PixelSize),
    Next(usize),
}

fn jpeg_frame(header: Header<'_>, at: usize) -> Option<JpegSegment> {
    let size = non_empty(header.be_u16(at + 7)?, header.be_u16(at + 5)?)?;
    Some(JpegSegment::Frame(size))
}

fn jpeg_skip(header: Header<'_>, at: usize) -> Option<JpegSegment> {
    let length = usize::try_from(header.be_u16(at + 2)?).ok()?;
    Some(JpegSegment::Next(at + 2 + length))
}

fn jpeg_segment(header: Header<'_>, at: usize) -> Option<JpegSegment> {
    if header.byte(at)? != 0xFF {
        return None;
    }
    if is_jpeg_frame_marker(header.byte(at + 1)?) {
        return jpeg_frame(header, at);
    }
    jpeg_skip(header, at)
}

fn jpeg_size(header: Header<'_>) -> Option<PixelSize> {
    if !header.starts_with(&[0xFF, 0xD8]) {
        return None;
    }
    let mut at = 2;
    loop {
        match jpeg_segment(header, at)? {
            JpegSegment::Frame(size) => return Some(size),
            JpegSegment::Next(next) => at = next,
        }
    }
}

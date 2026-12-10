//! Decoders for byte-body IPC saves (ADR 0278, ADR 0330).

use std::path::PathBuf;

// Headers carry small base64 UTF-8 values; note/image bytes never pass through JSON serialization.
fn decode_base64_header(
    headers: &tauri::http::HeaderMap,
    name: &str,
    missing: &str,
) -> Result<String, String> {
    use base64::Engine;

    let encoded = headers
        .get(name)
        .ok_or(missing)?
        .to_str()
        .map_err(|e| e.to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}

pub(super) fn decode_note_bytes_request(
    body: &tauri::ipc::InvokeBody,
    headers: &tauri::http::HeaderMap,
) -> Result<(PathBuf, String), String> {
    let path = decode_base64_header(headers, "x-tolaria-note-path", "Missing note path")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = body else {
        return Err("Note content must be UTF-8 bytes".to_string());
    };
    let content = String::from_utf8(bytes.clone()).map_err(|e| e.to_string())?;
    Ok((PathBuf::from(path), content))
}

pub(super) struct ImageBytesUpload<'a> {
    pub(super) vault_path: PathBuf,
    pub(super) filename: String,
    pub(super) bytes: &'a [u8],
}

pub(super) fn decode_image_bytes_request<'a>(
    body: &'a tauri::ipc::InvokeBody,
    headers: &tauri::http::HeaderMap,
) -> Result<ImageBytesUpload<'a>, String> {
    let vault_path = decode_base64_header(headers, "x-tolaria-vault-path", "Missing vault path")?;
    let filename = decode_base64_header(
        headers,
        "x-tolaria-image-filename",
        "Missing image filename",
    )?;
    let tauri::ipc::InvokeBody::Raw(bytes) = body else {
        return Err("Image content must be raw bytes".to_string());
    };
    Ok(ImageBytesUpload {
        vault_path: PathBuf::from(vault_path),
        filename,
        bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use tauri::http::HeaderMap;
    use tauri::ipc::InvokeBody;

    fn path_headers(path: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        let encoded = base64::engine::general_purpose::STANDARD.encode(path);
        headers.insert("x-tolaria-note-path", encoded.parse().unwrap());
        headers
    }

    #[test]
    fn embedded_image_bytes_and_unicode_path_roundtrip() {
        let path = "/vault/日本語 🖼.md";
        let content = format!(
            "![photo](data:image/png;base64,{})\nTyped — 日本語",
            "A".repeat(8 * 1024 * 1024)
        );
        let body = InvokeBody::Raw(content.as_bytes().to_vec());
        let (decoded_path, decoded_content) =
            decode_note_bytes_request(&body, &path_headers(path)).unwrap();
        assert_eq!(decoded_path, PathBuf::from(path));
        assert_eq!(decoded_content, content);
    }

    #[test]
    fn malformed_byte_requests_fail_without_writing() {
        let body = InvokeBody::Raw(vec![255]);
        assert!(decode_note_bytes_request(&body, &path_headers("/vault/note.md")).is_err());
        assert!(decode_note_bytes_request(&body, &HeaderMap::new()).is_err());
        let json = InvokeBody::Json(serde_json::json!({"content": "draft"}));
        assert!(decode_note_bytes_request(&json, &path_headers("/vault/note.md")).is_err());
        let mut invalid_headers = HeaderMap::new();
        invalid_headers.insert("x-tolaria-note-path", "%%%".parse().unwrap());
        assert!(decode_note_bytes_request(&body, &invalid_headers).is_err());
    }

    fn image_headers(vault_path: &str, filename: &str) -> HeaderMap {
        let engine = base64::engine::general_purpose::STANDARD;
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-tolaria-vault-path",
            engine.encode(vault_path).parse().unwrap(),
        );
        headers.insert(
            "x-tolaria-image-filename",
            engine.encode(filename).parse().unwrap(),
        );
        headers
    }

    #[test]
    fn large_image_bytes_and_unicode_names_roundtrip() {
        let mut image = vec![0u8; 8 * 1024 * 1024];
        image[..4].copy_from_slice(&[0x89, b'P', b'N', b'G']);
        let body = InvokeBody::Raw(image.clone());
        let upload =
            decode_image_bytes_request(&body, &image_headers("/vault/日本", "写真 🖼.png")).unwrap();
        assert_eq!(upload.vault_path, PathBuf::from("/vault/日本"));
        assert_eq!(upload.filename, "写真 🖼.png");
        assert_eq!(upload.bytes, image.as_slice());
    }

    #[test]
    fn malformed_image_byte_requests_fail_without_writing() {
        let body = InvokeBody::Raw(vec![0xff]);
        let mut missing_name = image_headers("/vault", "photo.png");
        missing_name.remove("x-tolaria-image-filename");
        assert!(decode_image_bytes_request(&body, &missing_name).is_err());
        let mut missing_vault = image_headers("/vault", "photo.png");
        missing_vault.remove("x-tolaria-vault-path");
        assert!(decode_image_bytes_request(&body, &missing_vault).is_err());
        let json = InvokeBody::Json(serde_json::json!({"data": "AA=="}));
        assert!(decode_image_bytes_request(&json, &image_headers("/vault", "photo.png")).is_err());
    }
}

use super::boundary::with_existing_path_in_requested_vault;
use crate::note_export::{write_docx, write_textbundle, NoteExport, NoteLocation};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum NoteExportFormat {
    Docx,
    Textbundle,
}

impl NoteExportFormat {
    fn extension(self) -> &'static str {
        match self {
            NoteExportFormat::Docx => "docx",
            NoteExportFormat::Textbundle => "textbundle",
        }
    }

    fn filter_name(self) -> &'static str {
        match self {
            NoteExportFormat::Docx => "Word",
            NoteExportFormat::Textbundle => "Textbundle",
        }
    }
}

/// The open note's Markdown and where it lives. The destination is never part
/// of the request: the backend asks the user for it in a native save dialog.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteExportRequest {
    format: NoteExportFormat,
    vault_path: String,
    note_path: String,
    markdown: String,
    default_filename: String,
}

/// Only the last path component of the suggested name, so it cannot point the
/// dialog somewhere else.
fn suggested_filename(request: &NoteExportRequest) -> String {
    let stem = Path::new(&request.default_filename)
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("Untitled Note");
    format!("{stem}.{}", request.format.extension())
}

fn write_export(request: &NoteExportRequest, output_path: &Path) -> Result<String, String> {
    with_existing_path_in_requested_vault(
        &request.vault_path,
        &request.note_path,
        |vault_root, note_path| {
            let export = NoteExport {
                location: NoteLocation {
                    vault_root: Path::new(vault_root),
                    note_path: Path::new(note_path),
                },
                markdown: &request.markdown,
                output_path,
            };
            let written = match request.format {
                NoteExportFormat::Docx => write_docx(export),
                NoteExportFormat::Textbundle => write_textbundle(export),
            }?;
            Ok(written.to_string_lossy().into_owned())
        },
    )
}

fn ask_for_destination(app: &tauri::AppHandle, request: &NoteExportRequest) -> Option<PathBuf> {
    let format = request.format;
    app.dialog()
        .file()
        .set_file_name(suggested_filename(request))
        .add_filter(format.filter_name(), &[format.extension()])
        .blocking_save_file()
        .and_then(|path| path.into_path().ok())
}

fn export_note_document_blocking(
    app: tauri::AppHandle,
    request: NoteExportRequest,
) -> Result<Option<String>, String> {
    // Validate the note before asking where to save it.
    with_existing_path_in_requested_vault(&request.vault_path, &request.note_path, |_, _| Ok(()))?;
    let Some(output_path) = ask_for_destination(&app, &request) else {
        return Ok(None);
    };
    write_export(&request, &output_path).map(Some)
}

/// Exports the open note as a Word file or a Textbundle after the user picks
/// where to save it; returns the path written, or nothing when cancelled.
#[tauri::command]
pub async fn export_note_document(
    app: tauri::AppHandle,
    request: NoteExportRequest,
) -> Result<Option<String>, String> {
    super::off_main_thread(move || export_note_document_blocking(app, request)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(vault: &Path, note: &Path) -> NoteExportRequest {
        NoteExportRequest {
            format: NoteExportFormat::Textbundle,
            vault_path: vault.to_string_lossy().into_owned(),
            note_path: note.to_string_lossy().into_owned(),
            markdown: "# Title\n".to_string(),
            default_filename: "../../elsewhere/Title.md".to_string(),
        }
    }

    #[test]
    fn rejects_a_note_outside_the_requested_vault() {
        let vault = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let note = elsewhere.path().join("note.md");
        std::fs::write(&note, "# Title\n").unwrap();
        let output = elsewhere.path().join("out.textbundle");
        assert!(write_export(&request(vault.path(), &note), &output).is_err());
        assert!(!output.exists());
    }

    #[test]
    fn suggests_only_a_filename_with_the_format_extension() {
        let vault = tempfile::tempdir().unwrap();
        let mut request = request(vault.path(), &vault.path().join("note.md"));
        assert_eq!(suggested_filename(&request), "Title.textbundle");
        request.format = NoteExportFormat::Docx;
        request.default_filename = "   ".to_string();
        assert_eq!(suggested_filename(&request), "Untitled Note.docx");
    }

    #[test]
    fn deserializes_the_frontend_request() {
        let request: NoteExportRequest = serde_json::from_str(
            r#"{"format":"docx","vaultPath":"/v","notePath":"/v/a.md","markdown":"x","defaultFilename":"a.md"}"#,
        )
        .unwrap();
        assert_eq!(request.format, NoteExportFormat::Docx);
        assert_eq!(request.format.filter_name(), "Word");
    }
}

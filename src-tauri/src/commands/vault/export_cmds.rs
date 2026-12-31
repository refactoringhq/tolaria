use super::boundary::with_existing_path_in_requested_vault;
use super::export_destination::{
    available_destination, export_folder_choice, resolve_export_folder, ExportFolderChoice,
};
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
/// of the request: the backend picks it from the export folder in Settings.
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

/// A free name in the export folder (Settings, else Downloads); `None` when
/// neither folder exists, so the caller asks instead.
fn destination_in_export_folder(
    request: &NoteExportRequest,
    choice: ExportFolderChoice,
) -> Result<Option<PathBuf>, String> {
    let folder = resolve_export_folder(choice)?;
    Ok(folder.map(|folder| available_destination(&folder, &suggested_filename(request))))
}

fn export_note_document_blocking(
    app: tauri::AppHandle,
    request: NoteExportRequest,
) -> Result<Option<String>, String> {
    // Validate the note before choosing where to save it.
    with_existing_path_in_requested_vault(&request.vault_path, &request.note_path, |_, _| Ok(()))?;
    let destination = match destination_in_export_folder(&request, export_folder_choice())? {
        Some(path) => Some(path),
        None => ask_for_destination(&app, &request),
    };
    let Some(output_path) = destination else {
        return Ok(None);
    };
    write_export(&request, &output_path).map(Some)
}

/// Exports the open note as a Word file or a Textbundle into the export folder
/// (Settings, else Downloads); returns the path written, or nothing when the
/// fallback save dialog is cancelled.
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
    fn exports_into_the_folder_from_settings_with_a_free_name() {
        let vault = tempfile::tempdir().unwrap();
        let note = vault.path().join("note.md");
        std::fs::write(&note, "# Title\n").unwrap();
        let export_test = tempfile::tempdir().unwrap();
        std::fs::create_dir(export_test.path().join("Title.textbundle")).unwrap();
        let downloads = tempfile::tempdir().unwrap();
        let request = request(vault.path(), &note);
        let choice = ExportFolderChoice {
            configured: Some(export_test.path().to_path_buf()),
            downloads: Some(downloads.path().to_path_buf()),
        };

        let destination = destination_in_export_folder(&request, choice)
            .unwrap()
            .unwrap();
        let written = write_export(&request, &destination).unwrap();

        assert_eq!(
            PathBuf::from(written),
            export_test.path().join("Title (1).textbundle")
        );
        assert!(export_test
            .path()
            .join("Title (1).textbundle/text.md")
            .is_file());
        assert_eq!(std::fs::read_dir(downloads.path()).unwrap().count(), 0);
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

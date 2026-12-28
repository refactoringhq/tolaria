use std::path::{Path, PathBuf};

/// The folders an export can go to: the one set in Settings, and Downloads.
pub(super) struct ExportFolderChoice {
    pub configured: Option<PathBuf>,
    pub downloads: Option<PathBuf>,
}

/// Reads the export folder from Settings and finds the Downloads folder.
pub(super) fn export_folder_choice() -> ExportFolderChoice {
    let configured = crate::settings::get_settings()
        .ok()
        .and_then(|settings| settings.export_folder)
        .map(PathBuf::from);
    let downloads =
        dirs::download_dir().or_else(|| dirs::home_dir().map(|home| home.join("Downloads")));
    ExportFolderChoice {
        configured,
        downloads,
    }
}

/// The folder set in Settings, else Downloads. A set folder that is gone is an
/// error rather than a silent fallback; `None` means neither exists, so the
/// caller asks the user instead.
pub(super) fn resolve_export_folder(choice: ExportFolderChoice) -> Result<Option<PathBuf>, String> {
    if let Some(folder) = choice.configured {
        return if folder.is_dir() {
            Ok(Some(folder))
        } else {
            Err(format!(
                "the export folder {} does not exist. Choose another one in Settings",
                folder.display()
            ))
        };
    }
    Ok(choice.downloads.filter(|folder| folder.is_dir()))
}

fn path_is_taken(path: &Path) -> bool {
    path.symlink_metadata().is_ok()
}

/// `filename` inside `folder`, or `name (1).ext`, `name (2).ext`… when it is
/// taken, so an export never replaces a file that is already there.
pub(super) fn available_destination(folder: &Path, filename: &str) -> PathBuf {
    let candidate = folder.join(filename);
    if !path_is_taken(&candidate) {
        return candidate;
    }
    let name = Path::new(filename);
    let stem = name
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(filename);
    let extension = name
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{value}"))
        .unwrap_or_default();
    (1..)
        .map(|index| folder.join(format!("{stem} ({index}){extension}")))
        .find(|path| !path_is_taken(path))
        .unwrap_or(candidate)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn choice(configured: Option<&Path>, downloads: Option<&Path>) -> ExportFolderChoice {
        ExportFolderChoice {
            configured: configured.map(Path::to_path_buf),
            downloads: downloads.map(Path::to_path_buf),
        }
    }

    #[test]
    fn uses_downloads_when_no_folder_is_set() {
        let downloads = tempfile::tempdir().unwrap();
        let folder = resolve_export_folder(choice(None, Some(downloads.path()))).unwrap();
        assert_eq!(folder.as_deref(), Some(downloads.path()));
    }

    #[test]
    fn uses_the_folder_set_in_settings_instead_of_downloads() {
        let downloads = tempfile::tempdir().unwrap();
        let export_test = tempfile::tempdir().unwrap();
        let folder =
            resolve_export_folder(choice(Some(export_test.path()), Some(downloads.path())))
                .unwrap();
        assert_eq!(folder.as_deref(), Some(export_test.path()));
    }

    #[test]
    fn reports_a_set_folder_that_no_longer_exists() {
        let downloads = tempfile::tempdir().unwrap();
        let gone = downloads.path().join("Export Test");
        let error = resolve_export_folder(choice(Some(&gone), Some(downloads.path()))).unwrap_err();
        assert!(error.contains("Export Test"), "{error}");
    }

    #[test]
    fn asks_when_there_is_no_downloads_folder() {
        let home = tempfile::tempdir().unwrap();
        let missing = home.path().join("Downloads");
        assert_eq!(
            resolve_export_folder(choice(None, Some(&missing))).unwrap(),
            None
        );
        assert_eq!(resolve_export_folder(choice(None, None)).unwrap(), None);
    }

    #[test]
    fn numbers_the_name_instead_of_replacing_an_existing_export() {
        let folder = tempfile::tempdir().unwrap();
        assert_eq!(
            available_destination(folder.path(), "Title.docx"),
            folder.path().join("Title.docx")
        );
        std::fs::write(folder.path().join("Title.docx"), "old").unwrap();
        std::fs::create_dir(folder.path().join("Title (1).docx")).unwrap();
        assert_eq!(
            available_destination(folder.path(), "Title.docx"),
            folder.path().join("Title (2).docx")
        );
    }

    #[test]
    fn numbers_a_name_without_an_extension() {
        let folder = tempfile::tempdir().unwrap();
        std::fs::write(folder.path().join("Title"), "old").unwrap();
        assert_eq!(
            available_destination(folder.path(), "Title"),
            folder.path().join("Title (1)")
        );
    }
}

use std::path::Path;

/// Removes a note file. macOS moves it to the Trash, other platforms delete it permanently.
/// Unit tests delete permanently everywhere so they never fill the developer's Trash.
fn remove_note_file(file: &Path) -> Result<(), String> {
    #[cfg(all(target_os = "macos", not(test)))]
    {
        move_to_macos_trash(file)
    }

    #[cfg(any(not(target_os = "macos"), test))]
    {
        std::fs::remove_file(file).map_err(|e| e.to_string())
    }
}

/// Fails, rather than deleting permanently, on volumes that have no Trash.
#[cfg(target_os = "macos")]
fn move_to_macos_trash(file: &Path) -> Result<(), String> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};

    let path = file
        .to_str()
        .ok_or_else(|| "Path is not valid UTF-8".to_string())?;
    let url = NSURL::fileURLWithPath(&NSString::from_str(path));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|e| e.localizedDescription().to_string())
}

/// Delete a single note file (see `remove_note_file`).
/// Returns the deleted path on success, or an error if the file doesn't exist.
pub fn delete_note(path: &str) -> Result<String, String> {
    let file = Path::new(path);
    if !file.exists() {
        return Err(format!("File does not exist: {}", path));
    }
    if !file.is_file() {
        return Err(format!("Path is not a file: {}", path));
    }
    remove_note_file(file).map_err(|e| format!("Failed to delete {}: {}", path, e))?;
    log::info!("Deleted note: {}", path);
    Ok(path.to_string())
}

/// Delete multiple note files from disk.
/// Returns the list of successfully deleted paths.
/// Skips files that don't exist or fail to delete (logs warnings).
pub fn batch_delete_notes(paths: &[String]) -> Result<Vec<String>, String> {
    let mut deleted = Vec::new();
    for path in paths {
        let file = Path::new(path.as_str());
        if !file.exists() {
            log::warn!("File does not exist, skipping: {}", path);
            continue;
        }
        match remove_note_file(file) {
            Ok(()) => {
                log::info!("Deleted note: {}", path);
                deleted.push(path.clone());
            }
            Err(e) => {
                log::warn!("Failed to delete {}: {}", path, e);
            }
        }
    }
    Ok(deleted)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;
    use tempfile::TempDir;

    fn create_test_file(dir: &Path, name: &str, content: &str) {
        let file_path = dir.join(name);
        if let Some(parent) = file_path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        let mut file = fs::File::create(file_path).unwrap();
        file.write_all(content.as_bytes()).unwrap();
    }

    #[test]
    fn test_delete_note_removes_file() {
        let dir = TempDir::new().unwrap();
        create_test_file(
            dir.path(),
            "doomed.md",
            "---\ntitle: Doomed\n---\n# Doomed\n",
        );
        let path = dir.path().join("doomed.md");
        assert!(path.exists());
        let result = delete_note(path.to_str().unwrap());
        assert!(result.is_ok());
        assert!(!path.exists());
    }

    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "moves a file to the real macOS Trash"]
    fn test_move_to_macos_trash_removes_file_from_vault() {
        let dir = TempDir::new().unwrap();
        create_test_file(dir.path(), "tolaria-trash-test.md", "# Trash test\n");
        let path = dir.path().join("tolaria-trash-test.md");
        move_to_macos_trash(&path).unwrap();
        assert!(!path.exists());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn test_move_to_macos_trash_reports_missing_file() {
        assert!(move_to_macos_trash(Path::new("/nonexistent/path.md")).is_err());
    }

    #[test]
    fn test_delete_note_nonexistent_file() {
        let result = delete_note("/nonexistent/path/that/does/not/exist.md");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("does not exist"));
    }

    #[test]
    fn test_batch_delete_notes_removes_files() {
        let dir = TempDir::new().unwrap();
        create_test_file(dir.path(), "a.md", "---\ntitle: A\n---\n# A\n");
        create_test_file(dir.path(), "b.md", "---\ntitle: B\n---\n# B\n");
        create_test_file(dir.path(), "keep.md", "---\ntitle: Keep\n---\n# Keep\n");

        let paths = vec![
            dir.path().join("a.md").to_str().unwrap().to_string(),
            dir.path().join("b.md").to_str().unwrap().to_string(),
        ];
        let deleted = batch_delete_notes(&paths).unwrap();
        assert_eq!(deleted.len(), 2);
        assert!(!dir.path().join("a.md").exists());
        assert!(!dir.path().join("b.md").exists());
        assert!(dir.path().join("keep.md").exists());
    }

    #[test]
    fn test_batch_delete_notes_skips_nonexistent() {
        let dir = TempDir::new().unwrap();
        create_test_file(dir.path(), "exists.md", "---\ntitle: X\n---\n# X\n");

        let paths = vec![
            dir.path().join("exists.md").to_str().unwrap().to_string(),
            "/nonexistent/path.md".to_string(),
        ];
        let deleted = batch_delete_notes(&paths).unwrap();
        assert_eq!(deleted.len(), 1);
        assert!(!dir.path().join("exists.md").exists());
    }
}

use crate::vault::{self, BaseViewFile, ViewDefinition, ViewFile};
use std::path::Path;

use super::boundary::{with_boundary, with_view_file};

#[tauri::command]
pub fn list_views(vault_path: String) -> Result<Vec<ViewFile>, String> {
    with_boundary(Some(vault_path.as_str()), |boundary| {
        Ok(vault::scan_views(boundary.requested_root()))
    })
}

/// Reads Obsidian `.base` files as saved Views. Read-only: never writes a `.base` file.
#[tauri::command]
pub fn list_base_views(vault_path: String) -> Result<Vec<BaseViewFile>, String> {
    with_boundary(Some(vault_path.as_str()), |boundary| {
        Ok(vault::scan_base_views(boundary.requested_root()))
    })
}

#[tauri::command]
pub fn save_view_cmd(
    vault_path: String,
    filename: String,
    definition: ViewDefinition,
) -> Result<(), String> {
    with_view_file(
        &vault_path,
        &filename,
        |requested_root, validated_filename| {
            vault::save_view(Path::new(requested_root), validated_filename, &definition)
        },
    )
}

#[tauri::command]
pub fn delete_view_cmd(vault_path: String, filename: String) -> Result<(), String> {
    with_view_file(
        &vault_path,
        &filename,
        |requested_root, validated_filename| {
            vault::delete_view(Path::new(requested_root), validated_filename)
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::{FilterCondition, FilterGroup, FilterNode, FilterOp};

    fn definition(name: &str) -> ViewDefinition {
        ViewDefinition {
            name: name.to_string(),
            icon: Some("star".to_string()),
            color: None,
            order: None,
            sort: Some("modified:desc".to_string()),
            list_properties_display: vec!["Priority".to_string()],
            presentation: None,
            filters: FilterGroup::All(vec![FilterNode::Condition(FilterCondition {
                field: "type".to_string(),
                op: FilterOp::Equals,
                value: Some(serde_yaml::Value::String("Project".to_string())),
                regex: false,
            })]),
        }
    }

    #[test]
    fn view_commands_roundtrip_through_validated_vault_paths() {
        let dir = tempfile::TempDir::new().unwrap();
        let vault_path = dir.path().to_string_lossy().to_string();

        assert!(list_views(vault_path.clone()).unwrap().is_empty());

        save_view_cmd(
            vault_path.clone(),
            "active-projects.yml".to_string(),
            definition("Active Projects"),
        )
        .unwrap();

        let views = list_views(vault_path.clone()).unwrap();
        assert_eq!(views.len(), 1);
        assert_eq!(views[0].filename, "active-projects.yml");
        assert_eq!(views[0].definition.name, "Active Projects");

        delete_view_cmd(vault_path.clone(), "active-projects.yml".to_string()).unwrap();

        assert!(list_views(vault_path).unwrap().is_empty());
    }

    #[test]
    fn delete_view_command_treats_missing_backing_file_as_deleted() {
        let dir = tempfile::TempDir::new().unwrap();
        let vault_path = dir.path().to_string_lossy().to_string();

        delete_view_cmd(vault_path.clone(), "stale-view.yml".to_string()).unwrap();

        assert!(list_views(vault_path).unwrap().is_empty());
    }

    #[test]
    fn base_views_are_listed_apart_and_cannot_be_saved_or_deleted() {
        let dir = tempfile::TempDir::new().unwrap();
        let vault_path = dir.path().to_string_lossy().to_string();
        let base = "filters:\n  and:\n    - file.hasTag(\"project\")\n";
        std::fs::write(dir.path().join("projects.base"), base).unwrap();

        assert!(list_views(vault_path.clone()).unwrap().is_empty());
        let base_views = list_base_views(vault_path.clone()).unwrap();
        assert_eq!(base_views[0].filename, "projects.base");
        assert!(base_views[0].warnings.is_empty());

        let save = save_view_cmd(
            vault_path.clone(),
            "projects.base".to_string(),
            definition("projects"),
        );
        assert!(save.is_err());
        assert!(delete_view_cmd(vault_path, "projects.base".to_string()).is_err());
        assert_eq!(
            std::fs::read_to_string(dir.path().join("projects.base")).unwrap(),
            base
        );
    }
}

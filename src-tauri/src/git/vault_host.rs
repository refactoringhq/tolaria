use super::command::{git_output_result, stdout_text};
use super::remote_config::primary_remote_url;
use super::upstream::sync_target;
use super::GitWorkspace;
use std::path::Path;

#[tauri::command]
pub(crate) async fn vault_git_host(vault_path: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = crate::commands::expand_tilde(&vault_path);
        destination(Path::new(path.as_ref()))
    })
    .await
    .map_err(|_| "vault_lookup_failed")?
    .map_err(|_| "git_lookup_failed".to_string())
}

fn destination(path: &Path) -> Result<Option<String>, String> {
    let Some(workspace) = GitWorkspace::resolve(path)? else {
        return Ok(None);
    };
    repository_destination(workspace.git_root())
}

fn repository_destination(root: &Path) -> Result<Option<String>, String> {
    let Some(primary) = primary_remote_url(root)? else {
        return Ok(None);
    };
    let Some(target) = sync_target(root)? else {
        return Ok(Some(provider(&primary)));
    };
    let output = git_output_result(root, &["remote", "get-url", "--", &target.remote])?;
    if !output.status.success() {
        return Err("unresolved_upstream".into());
    }
    Ok(Some(provider(&stdout_text(&output))))
}

// Never send a username, access token, repository path or query to the webview.
fn provider(remote: &str) -> String {
    let url = if remote.contains("://") {
        tauri::Url::parse(remote).ok()
    } else {
        scp_url(remote)
    };
    url.and_then(|url| url.host_str().map(str::to_ascii_lowercase))
        .unwrap_or_else(|| "Git".into())
}

fn scp_url(remote: &str) -> Option<tauri::Url> {
    let (authority, _) = remote.split_once(':')?;
    if authority.len() <= 1 || authority.contains(['/', '\\']) {
        return None;
    }
    tauri::Url::parse(&format!("ssh://{authority}")).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::{command::run_git, tests::setup_git_repo};

    #[test]
    fn reads_local_configuration_without_contacting_hosts() {
        let repo = setup_git_repo();
        let root = repo.path();
        assert_eq!(destination(root).unwrap(), None);
        run_git(
            root,
            &[
                "remote",
                "add",
                "origin",
                "https://user:pass@github.com/org/demo",
            ],
        )
        .unwrap();
        assert_eq!(destination(root).unwrap().as_deref(), Some("github.com"));
        run_git(
            root,
            &["remote", "add", "team", "git@codeberg.org:org/demo.git"],
        )
        .unwrap();
        run_git(root, &["config", "branch.main.remote", "team"]).unwrap();
        run_git(root, &["config", "branch.main.merge", "refs/heads/main"]).unwrap();
        assert_eq!(destination(root).unwrap().as_deref(), Some("codeberg.org"));
    }

    #[test]
    fn exposes_only_the_host_or_a_generic_git_label() {
        assert_eq!(
            provider("ssh://me@forge.example:2222/team/project"),
            "forge.example"
        );
        assert_eq!(provider("/tmp/backup.git"), "Git");
        assert_eq!(provider("file:///private/project"), "Git");
    }
}

//! Per-vault AI access (ADR 0329, ADR 0330).
//!
//! `vaults.json` can set `"aiAccess"` on a vault:
//!
//! - missing or `"shared"`: AI started in any vault may use it.
//! - `"isolated"`: AI started in this vault sees only this vault, and the
//!   vault is kept away from AI started elsewhere and from the MCP bridge.
//! - `"off"`: no AI agent, direct model target, or MCP bridge may use it, even
//!   when it is the active vault.
//!
//! The Node MCP server applies the same rules when it reads `vaults.json`
//! (`mcp-server/vault-path.js`).

use std::path::{Path, PathBuf};

use crate::vault_list::VaultList;

pub(crate) const AI_ACCESS_OFF: &str = "off";
pub(crate) const AI_ACCESS_ISOLATED: &str = "isolated";
pub(crate) const AI_ACCESS_OFF_ERROR: &str =
    "AI access is turned off for this vault. Change it in Settings to use AI here.";

fn comparable_path(path: &Path) -> PathBuf {
    path.components().collect()
}

fn paths_with_access(list: &VaultList, level: &str) -> Vec<PathBuf> {
    list.vaults
        .iter()
        .filter(|vault| vault.ai_access.as_deref() == Some(level))
        .map(|vault| comparable_path(Path::new(vault.path.trim())))
        .collect()
}

/// The AI access levels of the registered vaults, resolved once from the
/// vault registry.
#[derive(Debug, Clone, Default)]
pub(crate) struct AiVaultScope {
    off_paths: Vec<PathBuf>,
    isolated_paths: Vec<PathBuf>,
}

impl AiVaultScope {
    pub(crate) fn from_list(list: &VaultList) -> Self {
        Self {
            off_paths: paths_with_access(list, AI_ACCESS_OFF),
            isolated_paths: paths_with_access(list, AI_ACCESS_ISOLATED),
        }
    }

    /// Loads the scope from `vaults.json`. A registry that cannot be read
    /// blocks AI access instead of silently exposing every vault.
    pub(crate) fn load() -> Result<Self, String> {
        crate::vault_list::load_vault_list().map(|list| Self::from_list(&list))
    }

    fn is_off(&self, path: &Path) -> bool {
        self.off_paths.contains(&comparable_path(path))
    }

    fn is_isolated(&self, path: &Path) -> bool {
        self.isolated_paths.contains(&comparable_path(path))
    }

    /// Whether AI started in another vault, or the MCP bridge, may use the
    /// vault: it is neither off nor isolated.
    pub(crate) fn shares(&self, path: impl AsRef<Path>) -> bool {
        let path = path.as_ref();
        !self.is_off(path) && !self.is_isolated(path)
    }

    /// Refuses a run whose primary vault has AI access turned off.
    pub(crate) fn require_allowed(&self, path: impl AsRef<Path>) -> Result<(), String> {
        if self.is_off(path.as_ref()) {
            Err(AI_ACCESS_OFF_ERROR.to_string())
        } else {
            Ok(())
        }
    }

    /// The vaults an AI run started in `primary` may reach. A run in an
    /// isolated vault sees only that vault; a run in a shared vault sees the
    /// requested vaults that are shared; a run in an off vault is refused.
    pub(crate) fn run_vault_paths(
        &self,
        primary: &str,
        paths: Vec<String>,
    ) -> Result<Vec<String>, String> {
        self.require_allowed(primary)?;
        if self.is_isolated(Path::new(primary)) {
            return Ok(vec![primary.to_string()]);
        }
        Ok(self.filter_strings(paths))
    }

    pub(crate) fn filter_strings(&self, paths: Vec<String>) -> Vec<String> {
        paths.into_iter().filter(|path| self.shares(path)).collect()
    }

    pub(crate) fn filter_paths(&self, paths: Vec<PathBuf>) -> Vec<PathBuf> {
        paths.into_iter().filter(|path| self.shares(path)).collect()
    }

    /// Chooses the vaults the MCP bridge may serve. The bridge only serves
    /// shared vaults: when the requested primary vault is off or isolated, the
    /// first shared vault takes its place; when none is shared, the bridge is
    /// stopped (`None`).
    pub(crate) fn bridge_paths(
        &self,
        primary: Option<PathBuf>,
        paths: Vec<PathBuf>,
    ) -> (Option<PathBuf>, Vec<PathBuf>) {
        let paths = self.filter_paths(paths);
        let primary = primary
            .filter(|path| self.shares(path))
            .or_else(|| paths.first().cloned());
        (primary, paths)
    }
}

#[cfg(test)]
#[path = "vault_ai_access_tests.rs"]
mod tests;

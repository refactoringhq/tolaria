//! Per-vault AI access (ADR 0329).
//!
//! `vaults.json` can mark a vault with `"aiAccess": "off"`. Such a vault is
//! never handed to an AI agent, a direct model target, or the MCP bridge, even
//! when it is the active vault. The Node MCP server applies the same rule when
//! it reads `vaults.json` (`mcp-server/vault-path.js`).

use std::path::{Path, PathBuf};

use crate::vault_list::VaultList;

pub(crate) const AI_ACCESS_OFF: &str = "off";
pub(crate) const AI_ACCESS_OFF_ERROR: &str =
    "AI access is turned off for this vault. Change it in Settings to use AI here.";

fn comparable_path(path: &Path) -> PathBuf {
    path.components().collect()
}

/// The vaults an AI may not reach, resolved once from the vault registry.
#[derive(Debug, Clone, Default)]
pub(crate) struct AiVaultScope {
    off_paths: Vec<PathBuf>,
}

impl AiVaultScope {
    pub(crate) fn from_list(list: &VaultList) -> Self {
        let off_paths = list
            .vaults
            .iter()
            .filter(|vault| vault.ai_access.as_deref() == Some(AI_ACCESS_OFF))
            .map(|vault| comparable_path(Path::new(vault.path.trim())))
            .collect();
        Self { off_paths }
    }

    /// Loads the scope from `vaults.json`. A registry that cannot be read
    /// blocks AI access instead of silently exposing every vault.
    pub(crate) fn load() -> Result<Self, String> {
        crate::vault_list::load_vault_list().map(|list| Self::from_list(&list))
    }

    pub(crate) fn allows(&self, path: impl AsRef<Path>) -> bool {
        let candidate = comparable_path(path.as_ref());
        !self.off_paths.contains(&candidate)
    }

    pub(crate) fn require_allowed(&self, path: impl AsRef<Path>) -> Result<(), String> {
        if self.allows(path) {
            Ok(())
        } else {
            Err(AI_ACCESS_OFF_ERROR.to_string())
        }
    }

    pub(crate) fn filter_strings(&self, paths: Vec<String>) -> Vec<String> {
        paths.into_iter().filter(|path| self.allows(path)).collect()
    }

    pub(crate) fn filter_paths(&self, paths: Vec<PathBuf>) -> Vec<PathBuf> {
        paths.into_iter().filter(|path| self.allows(path)).collect()
    }

    /// Chooses the vaults the MCP bridge may serve. When the requested
    /// primary vault is off, the first allowed vault takes its place; when no
    /// vault is allowed, the bridge is stopped (`None`).
    pub(crate) fn bridge_paths(
        &self,
        primary: Option<PathBuf>,
        paths: Vec<PathBuf>,
    ) -> (Option<PathBuf>, Vec<PathBuf>) {
        let paths = self.filter_paths(paths);
        let primary = primary
            .filter(|path| self.allows(path))
            .or_else(|| paths.first().cloned());
        (primary, paths)
    }
}

#[cfg(test)]
#[path = "vault_ai_access_tests.rs"]
mod tests;

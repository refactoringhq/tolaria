import { useMemo, useState } from "react";
import { buildVaultActions } from "./vaultMenuActions";
import {
	useIncludedVaults,
	useVaultMenuInteractions,
} from "./vaultMenuInteractions";
import type { VaultMenuProps } from "./vaultMenuTypes";

export function useVaultMenuModel(props: VaultMenuProps) {
	const {
		vaults,
		vaultPath,
		onSwitchVault,
		onOpenLocalFolder,
		onCreateEmptyVault,
		defaultWorkspacePath,
		onSetDefaultWorkspace,
		onCloneVault,
		onCloneGettingStarted,
		onUpdateWorkspaceIdentity,
		multiWorkspaceEnabled = false,
		open: controlledOpen,
		onOpenChange,
	} = props;
	const [internalOpen, setInternalOpen] = useState(false);
	const open = controlledOpen ?? internalOpen;
	const setOpen = onOpenChange ?? setInternalOpen;
	const defaultPath = multiWorkspaceEnabled
		? (defaultWorkspacePath ?? vaultPath)
		: vaultPath;
	const includedVaults = useIncludedVaults(vaults, defaultPath);
	const interactions = useVaultMenuInteractions({
		defaultPath,
		includedVaults,
		multiWorkspaceEnabled,
		onSetDefaultWorkspace,
		onSwitchVault,
		onUpdateWorkspaceIdentity,
		setOpen,
		vaultPath,
	});
	const actions = useMemo(
		() =>
			buildVaultActions({
				multiWorkspaceEnabled,
				onCreateEmptyVault,
				onCloneGettingStarted,
				onCloneVault,
				onOpenLocalFolder,
			}),
		[
			multiWorkspaceEnabled,
			onCreateEmptyVault,
			onCloneGettingStarted,
			onCloneVault,
			onOpenLocalFolder,
		],
	);
	return { actions, defaultPath, interactions, open, setOpen };
}

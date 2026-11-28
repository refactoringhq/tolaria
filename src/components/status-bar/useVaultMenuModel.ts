import { useMemo, useRef, useState } from "react";
import { useDismissibleLayer } from "./useDismissibleLayer";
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
	const menuRef = useRef<HTMLDivElement>(null);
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
	useDismissibleLayer(open && !props.sidebar, menuRef, () => setOpen(false));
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
	return { actions, defaultPath, interactions, menuRef, open, setOpen };
}

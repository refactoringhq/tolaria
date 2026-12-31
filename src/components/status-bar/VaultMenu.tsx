import { type ReactNode, useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { type AppLocale, translate } from "../../lib/i18n";
import { ConfirmDeleteDialog } from "../ConfirmDeleteDialog";
import type { VaultOption } from "./types";
import { useVaultMenuModel } from "./useVaultMenuModel";
import { VaultMenuList } from "./VaultMenuList";
import { VaultMenuAction, VaultMenuHeader } from "./VaultMenuRows";
import { VaultMenuTrigger } from "./VaultMenuTrigger";
import { vaultLabelAt } from "./vaultLabel";
import type {
	VaultMenuPopoverProps,
	VaultMenuRemoveConfirmDialogProps,
	VaultMenuWorkspaceSectionProps,
} from "./vaultMenuComponentTypes";
import type { VaultMenuProps } from "./vaultMenuTypes";

interface VaultMenuDisplayInput {
	vaults: VaultOption[];
	defaultPath: string;
	locale: AppLocale;
	onRemoveVault: VaultMenuProps["onRemoveVault"];
	multiWorkspaceEnabled: boolean;
}

function vaultMenuDisplay({
	vaults,
	defaultPath,
	locale,
	onRemoveVault,
	multiWorkspaceEnabled,
}: VaultMenuDisplayInput) {
	return {
		activeVaultLabel: vaultLabelAt(vaults, defaultPath, locale),
		canRemove: !!onRemoveVault && vaults.length > 1,
		menuMinWidth: multiWorkspaceEnabled ? 340 : 220,
	};
}

function VaultMenuWorkspaceSection(props: VaultMenuWorkspaceSectionProps) {
	const { locale, onOpenVaultSettings, setOpen } = props;
	const openSettings = onOpenVaultSettings
		? () => {
				onOpenVaultSettings();
				setOpen(false);
			}
		: undefined;

	return (
		<>
			<VaultMenuHeader locale={locale} onOpenVaultSettings={openSettings} />
			<div
				style={{
					height: 1,
					background: "var(--border)",
					margin: "2px 0 4px",
				}}
			/>
		</>
	);
}

function VaultMenuRemoveConfirmDialog(
	props: VaultMenuRemoveConfirmDialogProps,
) {
	const {
		locale,
		onRemoveVault,
		setOpen,
		setVaultPendingRemoval,
		vaultPendingRemoval,
	} = props;
	const closeDialog = () => setVaultPendingRemoval(null);
	const confirmRemoval = () => {
		if (vaultPendingRemoval) onRemoveVault?.(vaultPendingRemoval.path);
		setVaultPendingRemoval(null);
		setOpen(false);
	};

	return (
		<ConfirmDeleteDialog
			open={!!vaultPendingRemoval}
			title={translate(locale, "status.vault.removeConfirmTitle")}
			message={translate(locale, "status.vault.removeConfirmMessage", {
				label: vaultPendingRemoval?.label ?? "",
			})}
			confirmLabel={translate(locale, "status.vault.removeConfirmAction")}
			onCancel={closeDialog}
			onConfirm={confirmRemoval}
		/>
	);
}

function VaultMenuPopover(options: VaultMenuPopoverProps) {
	const {
		actions,
		canRemove,
		defaultPath,
		disableMountToggleForPath,
		locale,
		menuMinWidth,
		multiWorkspaceEnabled,
		onMountedChange,
		onOpenVaultSettings,
		onRemoveVault,
		onReorderVaults,
		onSelectVault,
		setOpen,
		setVaultPendingRemoval,
		vaults,
	} = options;
	return (
		<PopoverContent
			align="start"
			side="bottom"
			className="max-h-[var(--radix-popover-content-available-height)] max-w-[var(--radix-popover-content-available-width)] overflow-y-auto p-1.5"
			style={{ width: menuMinWidth }}
			data-testid="vault-menu-popover"
		>
			{multiWorkspaceEnabled && (
				<VaultMenuWorkspaceSection
					locale={locale}
					onOpenVaultSettings={onOpenVaultSettings}
					setOpen={setOpen}
				/>
			)}
			<VaultMenuList
				canRemove={canRemove}
				defaultPath={defaultPath}
				disableMountToggleForPath={disableMountToggleForPath}
				locale={locale}
				multiWorkspaceEnabled={multiWorkspaceEnabled}
				onMountedChange={onMountedChange}
				onRemoveVault={onRemoveVault}
				onReorderVaults={onReorderVaults}
				onSelectVault={onSelectVault}
				setVaultPendingRemoval={setVaultPendingRemoval}
				vaults={vaults}
			/>
			<VaultMenuActions actions={actions} locale={locale} setOpen={setOpen} />
		</PopoverContent>
	);
}

function VaultMenuActions({
	actions,
	locale,
	setOpen,
}: Pick<VaultMenuPopoverProps, "actions" | "locale" | "setOpen">) {
	return (
		<>
			{actions.length > 0 && (
				<div
					style={{ height: 1, background: "var(--border)", margin: "4px 0" }}
				/>
			)}
			{actions.map((action) => (
				<VaultMenuAction
					key={action.key}
					Icon={action.Icon}
					labelKey={action.labelKey}
					testId={action.testId}
					accent={action.accent}
					locale={locale}
					onClick={() => {
						action.onClick();
						setOpen(false);
					}}
				/>
			))}
		</>
	);
}

export function VaultMenu(props: VaultMenuProps) {
	const {
		vaults,
		onRemoveVault,
		multiWorkspaceEnabled = false,
		locale = "en",
	} = props;
	const model = useVaultMenuModel(props);
	const { defaultPath, open, setOpen } = model;
	const [vaultPendingRemoval, setVaultPendingRemoval] =
		useState<VaultOption | null>(null);
	const display = vaultMenuDisplay({
		vaults,
		defaultPath,
		locale,
		onRemoveVault,
		multiWorkspaceEnabled,
	});
	const { popup, confirmRemoval } = buildVaultMenuContent({
		props,
		model,
		display,
		setVaultPendingRemoval,
		vaultPendingRemoval,
	});
	return (
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger asChild>
				<VaultMenuTrigger
					vaultLabel={display.activeVaultLabel}
					aria-label={translate(locale, "status.vault.switch")}
				/>
			</PopoverTrigger>
			{popup}
			{confirmRemoval}
		</Popover>
	);
}

function buildVaultMenuContent(options: {
	props: VaultMenuProps;
	model: ReturnType<typeof useVaultMenuModel>;
	display: ReturnType<typeof vaultMenuDisplay>;
	setVaultPendingRemoval: (vault: VaultOption | null) => void;
	vaultPendingRemoval: VaultOption | null;
}): { popup: ReactNode; confirmRemoval: ReactNode } {
	const { props, model, display, setVaultPendingRemoval, vaultPendingRemoval } =
		options;
	const { interactions } = model;
	const popoverOptions: VaultMenuPopoverProps = {
		actions: model.actions,
		canRemove: display.canRemove,
		defaultPath: model.defaultPath,
		disableMountToggleForPath: interactions.disableMountToggleForPath,
		locale: props.locale ?? "en",
		menuMinWidth: display.menuMinWidth,
		multiWorkspaceEnabled: props.multiWorkspaceEnabled ?? false,
		onMountedChange: interactions.handleMountedChange,
		onOpenVaultSettings: props.onOpenVaultSettings,
		onRemoveVault: props.onRemoveVault,
		onReorderVaults: props.onReorderVaults,
		onSelectVault: interactions.handleSelectVault,
		setOpen: model.setOpen,
		setVaultPendingRemoval,
		vaults: props.vaults,
	};
	return {
		popup: <VaultMenuPopover {...popoverOptions} />,
		confirmRemoval: (
			<VaultMenuRemoveConfirmDialog
				locale={popoverOptions.locale}
				onRemoveVault={popoverOptions.onRemoveVault}
				setOpen={popoverOptions.setOpen}
				setVaultPendingRemoval={setVaultPendingRemoval}
				vaultPendingRemoval={vaultPendingRemoval}
			/>
		),
	};
}

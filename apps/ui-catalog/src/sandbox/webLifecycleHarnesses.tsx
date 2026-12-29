import { WarningCircle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { DeletedNotePane } from "@/components/deleted-notes/DeletedNotePane";
import { DeletedNotesList } from "@/components/deleted-notes/DeletedNotesList";
import { NoteHistoryDrawer } from "@/components/note-history/NoteHistoryDrawer";
import { SettingsPanel } from "@/components/SettingsPanel";
import { Toast } from "@/components/Toast";
import { Button } from "@/components/ui/button";
import { ConflictCopyNotice } from "@/components/web-chrome/ConflictCopyNotice";
import { ReadOnlyPill } from "@/components/web-chrome/ReadOnlyPill";
import { SessionDialog } from "@/components/web-chrome/SessionDialog";
import { SubscriptionNotices } from "@/components/web-chrome/SubscriptionNotices";
import { NoticeAction, WebNoticeBar } from "@/components/web-chrome/WebNoticeBar";
import { WebSyncControl } from "@/components/web-chrome/WebSyncControl";
import { publishPhoneNoteStack } from "@/hooks/phoneNoteStackStore";
import { resetAccountForTests } from "@/lib/account/accountStore";
import { refreshVaultDescription } from "@/lib/account/vaultDescription";
import { showDeletedNote } from "@/lib/deletedNotes/deletedNotesStore";
import { openNoteHistory } from "@/lib/noteHistory/noteHistoryDrawerStore";
import { resolvePlatformCapabilities } from "@/lib/platformCapabilities";
import { resetVaultAccessForTests } from "@/lib/sharing/vaultAccess";
import { createDesktopSettings } from "./fixtures/desktopFixtures.ts";
import {
	type AccountPlanPreset,
	createDeletedNotes,
	createSimpleVaultEntries,
	createWebAccount,
	createWebVaultMarkdownFiles,
} from "./fixtures/webFixtures.ts";
import { type ControlMap, emitSandboxEvent } from "./sandboxBridge.ts";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";
import { useHostedSandboxBackend } from "./useHostedSandboxBackend.ts";

export function SessionDialogHarness({ roleLabel }: { roleLabel: string }) {
	const [open, setOpen] = useState(true);
	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Session Dialog ({roleLabel})
			</Button>
			<SessionDialog
				open={open}
				onLater={() => {
					setOpen(false);
					emitSandboxEvent("session:not-now", roleLabel);
				}}
				locale="en"
			/>
		</SandboxStageFrame>
	);
}

export function SessionWritingOnHarness({
	controls,
}: {
	controls: ControlMap;
}) {
	const unsent = Number(controls.unsentCount ?? 2);
	return (
		<SandboxStageFrame layout="workspace-bar">
			<div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2">
				<WebSyncControl
					problem={{
						kind: "unsent",
						label: `${unsent} unsent`,
						description:
							"Your edits are saved on this device and will sync once you log in again.",
					}}
					locale="en"
				/>
				<span className="text-xs text-[var(--text-secondary)]">
					Editor remains unlocked while logged out
				</span>
			</div>
			<WebNoticeBar
				icon={WarningCircle}
				action={
					<NoticeAction asChild>
						<a href="/login?next=/auth/done">Log in</a>
					</NoticeAction>
				}
			>
				Your session ended. Your changes are kept on this device until you log
				in again.
			</WebNoticeBar>
		</SandboxStageFrame>
	);
}

export function ToastStageHarness({
	message,
	actionLabel,
}: {
	message: string;
	actionLabel?: string;
}) {
	const [visible, setVisible] = useState(true);
	return (
		<SandboxStageFrame layout="workspace-bar">
			<div className="flex items-center justify-center border-t border-[var(--border-subtle)] bg-[var(--surface-app)] p-3">
				<Button
					type="button"
					variant="outline"
					size="xs"
					onClick={() => setVisible(true)}
				>
					Replay toast
				</Button>
			</div>
			<Toast
				message={
					visible
						? actionLabel
							? {
									text: message,
									action: {
										label: actionLabel,
										run: () => emitSandboxEvent("toast:action", actionLabel),
									},
								}
							: message
						: null
				}
				duration={60_000}
				onDismiss={() => setVisible(false)}
			/>
		</SandboxStageFrame>
	);
}

export function SubscriptionNoticeHarness({
	preset,
	showReadOnlyPill = false,
	memberView = false,
}: {
	preset: AccountPlanPreset;
	showReadOnlyPill?: boolean;
	memberView?: boolean;
}) {
	const ready = useHostedSandboxBackend({
		accountPreset: preset,
		endedSharedVault: memberView,
		accessMode: memberView ? "shared-viewer" : "owner",
	});

	useEffect(() => {
		if (!ready) return;
		if (memberView) {
			window.history.replaceState(null, "", "/vaults/v_shared/");
			void refreshVaultDescription();
		} else {
			resetAccountForTests({
				status: "ready",
				account: createWebAccount(preset),
			});
		}
		return () => {
			if (memberView) {
				window.history.replaceState(null, "", "/sandbox.html");
			}
		};
	}, [ready, preset, memberView]);

	return (
		<SandboxStageFrame layout="workspace-bar">
			{showReadOnlyPill && (
				<div className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2">
					<ReadOnlyPill locale="en" />
					<span className="text-xs text-[var(--text-secondary)]">
						{memberView
							? "Shared vault — read-only until owner renews"
							: "Owner vault — export and resubscribe remain enabled"}
					</span>
				</div>
			)}
			{ready && (
				<SubscriptionNotices
					locale="en"
					onExport={() => emitSandboxEvent("subscription:export", ".zip")}
				/>
			)}
		</SandboxStageFrame>
	);
}

export function WebConfirmDeleteHarness({
	controls,
}: {
	controls: ControlMap;
}) {
	const [open, setOpen] = useState(true);
	const unlimited = controls.unlimitedHistory === true;
	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Delete Dialog
			</Button>
			<ConfirmDeleteDialog
				open={open}
				restorable
				title='Delete "Q1 Architecture Roadmap"?'
				message={
					unlimited
						? "You can restore it later from Recently deleted."
						: "You can restore it from Recently deleted for 30 days."
				}
				confirmLabel="Delete"
				onConfirm={() => {
					emitSandboxEvent("delete:confirm", "restorable");
					setOpen(false);
				}}
				onCancel={() => {
					emitSandboxEvent("delete:cancel", "restorable");
					setOpen(false);
				}}
			/>
		</SandboxStageFrame>
	);
}

export function DeletedNotesHarness({
	empty = false,
	phonePreview = false,
}: {
	empty?: boolean;
	phonePreview?: boolean;
}) {
	const ready = useHostedSandboxBackend({ emptyDeleted: empty });
	const entries = createSimpleVaultEntries(createWebVaultMarkdownFiles());

	useEffect(() => {
		if (!ready) return;
		publishPhoneNoteStack(
			phonePreview
				? {
						active: true,
						pane: "note",
						backToList: () => emitSandboxEvent("phone-stack", "back-to-list"),
						showNavigation: () =>
							emitSandboxEvent("phone-stack", "show-navigation"),
						showList: () => emitSandboxEvent("phone-stack", "show-list"),
						showNote: () => emitSandboxEvent("phone-stack", "show-note"),
						showPreview: () => emitSandboxEvent("phone-stack", "show-preview"),
					}
				: null,
		);
		if (!empty) {
			const [first] = createDeletedNotes();
			if (first) showDeletedNote(first);
		}
		return () => publishPhoneNoteStack(null);
	}, [ready, empty, phonePreview]);

	const restoreActions = {
		vaultPath: "/Product Notes",
		reloadVault: async () => entries,
		reloadFolders: async () => undefined,
		onSelect: (sel: { kind: string }) =>
			emitSandboxEvent("deleted:select-folder", sel.kind),
		onOpenNote: (entry: { title: string }) =>
			emitSandboxEvent("deleted:open", entry.title),
		onToast: (toast: string | { text: string }) =>
			emitSandboxEvent(
				"toast",
				typeof toast === "string" ? toast : toast.text,
			),
	};

	if (phonePreview) {
		return (
			<SandboxStageFrame layout="full">
				{ready && <DeletedNotePane app={restoreActions} locale="en" />}
			</SandboxStageFrame>
		);
	}

	return (
		<SandboxStageFrame layout="full">
			{ready && (
				<div className="flex h-full">
					<div className="w-80 border-r border-[var(--border-subtle)]">
						<DeletedNotesList
							entries={entries}
							sidebarCollapsed={false}
							onLeave={() => emitSandboxEvent("deleted:leave", "closed")}
							locale="en"
						/>
					</div>
					<div className="flex-1 min-w-0">
						<DeletedNotePane app={restoreActions} locale="en" />
					</div>
				</div>
			)}
		</SandboxStageFrame>
	);
}

export function WebSyncPopoverHarness({ controls }: { controls: ControlMap }) {
	const kind =
		controls.kind === "conflict" || controls.kind === "unsent"
			? controls.kind
			: "offline";
	const showConflictBanner = controls.showConflictBanner === true;
	const descriptions = {
		offline:
			"Connection lost. Your changes stay safe on this device until Tolaria reconnects.",
		conflict:
			"A conflicting edit arrived from another session and was saved as a conflict copy.",
		unsent:
			"2 changes are queued on this device and will upload automatically.",
	};
	const labels = {
		offline: "Offline",
		conflict: "Conflict copy",
		unsent: "2 unsent",
	};

	return (
		<SandboxStageFrame layout="popover">
			<div className="space-y-4">
				<WebSyncControl
					problem={{
						kind,
						label: labels[kind],
						description: descriptions[kind],
					}}
					locale="en"
				/>
				<p className="text-xs text-[var(--text-secondary)]">
					Click the sync pill above to inspect its popover.
				</p>
			</div>
			{showConflictBanner && (
				<ConflictCopyNotice
					conflictCopy="roadmap/q1-architecture (conflict 2026-12-28).md"
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

export function WebSettingsHarness() {
	const [open, setOpen] = useState(true);
	const [settings, setSettings] = useState(createDesktopSettings);
	return (
		<SandboxStageFrame layout="full">
			<div className="flex h-full items-center justify-center">
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => setOpen(true)}
				>
					Reopen Web Settings
				</Button>
			</div>
			<SettingsPanel
				open={open}
				settings={settings}
				platformCapabilities={resolvePlatformCapabilities("remote")}
				onSave={(next) => {
					setSettings(next);
					emitSandboxEvent("web-settings:save", `theme=${next.theme_mode}`);
				}}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "SettingsPanel (Web)");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function OwnerHistoryHarness() {
	const ready = useHostedSandboxBackend({ accessMode: "owner" });
	useEffect(() => {
		if (!ready) return;
		resetVaultAccessForTests({ kind: "owner" });
		openNoteHistory("roadmap/q1-architecture.md");
	}, [ready]);

	return (
		<SandboxStageFrame layout="centered">
			{ready && (
				<NoteHistoryDrawer notePath="roadmap/q1-architecture.md" locale="en" />
			)}
		</SandboxStageFrame>
	);
}

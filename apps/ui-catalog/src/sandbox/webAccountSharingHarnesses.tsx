import { useEffect, useState } from "react";
import { NoteHistoryDrawer } from "@/components/note-history/NoteHistoryDrawer";
import { SharedNoteGone } from "@/components/shared-notes/SharedNoteGone";
import { SharedNotesList } from "@/components/shared-notes/SharedNotesList";
import { SharedRoleBadge } from "@/components/shared-notes/SharedRoleBadge";
import { SharedStart } from "@/components/shared-notes/SharedStart";
import { AccessRevokedDialog } from "@/components/sharing/AccessRevokedDialog";
import { LeaveShareDialog } from "@/components/sharing/LeaveShareDialog";
import { ShareDialog } from "@/components/sharing/ShareDialog";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { AccountAvatar } from "@/components/web-chrome/AccountAvatar";
import { AccountMenu } from "@/components/web-chrome/AccountMenu";
import { InvitationWelcome } from "@/components/web-chrome/InvitationWelcome";
import { LogOutDialog } from "@/components/web-chrome/LogOutDialog";
import { RenameVaultDialog } from "@/components/web-chrome/RenameVaultDialog";
import { WebVaultMenu } from "@/components/web-chrome/WebVaultMenu";
import { WEB_MENU_CLASS } from "@/components/web-chrome/webMenu";
import { resetAccountForTests } from "@/lib/account/accountStore";
import { keepInstallQuestion } from "@/lib/installApp";
import { openNoteHistory } from "@/lib/noteHistory/noteHistoryDrawerStore";
import { resetAcceptedInvitationForTests } from "@/lib/sharing/invitationWelcome";
import { askToLeave } from "@/lib/sharing/leavingShare";
import { resetVaultAccessForTests } from "@/lib/sharing/vaultAccess";
import {
	type AccountPlanPreset,
	createIncomingShares,
	createSimpleVaultEntries,
	createWebAccount,
	createWebVaultMarkdownFiles,
} from "./fixtures/webFixtures.ts";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";
import { type ControlMap, emitSandboxEvent } from "./sandboxBridge.ts";
import { useHostedSandboxBackend } from "./useHostedSandboxBackend.ts";
import type { VirtualBackendOptions } from "./virtualBackend.ts";

/** Stands in for a browser that can install the site; its question only says that it was asked. */
function useInstallOffer(offered: boolean): void {
	useEffect(() => keepInstallQuestion(), []);
	useEffect(() => {
		if (!offered) return;
		const prompt = async () => emitSandboxEvent("install-app:ask", "open");
		const userChoice = Promise.resolve({ outcome: "dismissed" });
		const offer = new Event("beforeinstallprompt", { cancelable: true });
		window.dispatchEvent(Object.assign(offer, { prompt, userChoice }));
		return () => void window.dispatchEvent(new Event("appinstalled"));
	}, [offered]);
}

export function AccountMenuHarness({ controls }: { controls: ControlMap }) {
	const plan = String(controls.plan ?? "active") as AccountPlanPreset;
	const loggedOut = controls.loggedOut === true;
	useInstallOffer(controls.installable === true);
	const [open, setOpen] = useState(true);
	const account = createWebAccount(plan);
	const state = loggedOut
		? ({ status: "logged_out", account: null } as const)
		: ({ status: "ready", account } as const);

	return (
		<SandboxStageFrame layout="popover">
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						className="rounded-full"
						aria-label="Open account menu"
					>
						{account.user && (
							<AccountAvatar user={account.user} className="size-7" />
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent align="start" className={WEB_MENU_CLASS}>
					<AccountMenu
						state={state}
						pick={(action) => () => {
							emitSandboxEvent("account-menu:select", action.name || "action");
							action();
						}}
						onOpenSettings={() =>
							emitSandboxEvent("account-menu:settings", "open")
						}
						onLogOut={() => emitSandboxEvent("account-menu:log-out", "clicked")}
						locale="en"
					/>
				</PopoverContent>
			</Popover>
		</SandboxStageFrame>
	);
}

export function VaultMenuHarness({ controls }: { controls: ControlMap }) {
	const plan = String(controls.plan ?? "active") as AccountPlanPreset;
	const [open, setOpen] = useState(true);
	const ready = useHostedSandboxBackend({ accountPreset: plan });

	return (
		<SandboxStageFrame layout="popover">
			{ready && (
				<WebVaultMenu
					vaultLabel="Product Notes"
					open={open}
					onOpenChange={setOpen}
					onOpenDialog={(dialog) =>
						emitSandboxEvent("vault-menu:dialog", dialog)
					}
					onOpenDeletedNotes={() =>
						emitSandboxEvent("vault-menu:deleted-notes", "open")
					}
					onExport={() => emitSandboxEvent("vault-menu:export", ".zip")}
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

export function RenameVaultHarness({ controls }: { controls: ControlMap }) {
	const [open, setOpen] = useState(true);
	const renameError = controls.simulateError === true;
	const ready = useHostedSandboxBackend({ renameError });

	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Rename Dialog
			</Button>
			{ready && (
				<RenameVaultDialog
					open={open}
					vault={{ id: "v_demo", name: "Product Notes" }}
					onClose={() => {
						setOpen(false);
						emitSandboxEvent("dialog:close", "RenameVaultDialog");
					}}
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

export function LogOutHarness({ controls }: { controls: ControlMap }) {
	const [open, setOpen] = useState(true);
	const mode = String(controls.reason ?? "unsent-many");
	const question =
		mode === "unreachable"
			? ({ kind: "unreachable" } as const)
			: ({ kind: "unsent", count: mode === "unsent-one" ? 1 : 3 } as const);

	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Log Out Dialog
			</Button>
			<LogOutDialog
				open={open}
				busy={controls.busy === true}
				question={question}
				onConfirm={() => {
					emitSandboxEvent("log-out:confirm", mode);
					setOpen(false);
				}}
				onCancel={() => {
					emitSandboxEvent("log-out:cancel", mode);
					setOpen(false);
				}}
				locale="en"
			/>
		</SandboxStageFrame>
	);
}

export function ShareDialogHarness({
	notePath,
	backendOptions,
}: {
	notePath: string | null;
	backendOptions: VirtualBackendOptions;
}) {
	const [open, setOpen] = useState(true);
	const ready = useHostedSandboxBackend(backendOptions);

	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Share Dialog
			</Button>
			{ready && (
				<ShareDialog
					open={open}
					onOpenChange={(next) => {
						setOpen(next);
						if (!next) emitSandboxEvent("dialog:close", "ShareDialog");
					}}
					vaultId="v_demo"
					notePath={notePath}
					noteTitle="Q1 Architecture Roadmap"
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

function askAboutLeaving(wholeVault: boolean): void {
	const [share] = createIncomingShares();
	if (wholeVault) askToLeave({ ...share, scope: "*" }, "Product Notes");
	else askToLeave(share, "Q1 Architecture Roadmap");
}

export function LeaveShareHarness({ controls }: { controls: ControlMap }) {
	const wholeVault = controls.wholeVault === true;
	const ready = useHostedSandboxBackend({});
	useEffect(() => {
		if (ready) askAboutLeaving(wholeVault);
	}, [ready, wholeVault]);

	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => askAboutLeaving(wholeVault)}
			>
				Reopen Leave Dialog
			</Button>
			{ready && <LeaveShareDialog locale="en" />}
		</SandboxStageFrame>
	);
}

export function AccessRevokedHarness({ controls }: { controls: ControlMap }) {
	const linkVisitor = controls.linkVisitor === true;
	const noVault = controls.noOwnVault === true;
	const ready = useHostedSandboxBackend({
		accountPreset: noVault ? "no-vault" : "active",
	});

	return (
		<SandboxStageFrame layout="centered">
			{ready && (
				<AccessRevokedDialog
					open
					linkVisitor={linkVisitor}
					onShowSharedWithMe={() =>
						emitSandboxEvent("revoked:shared-with-me", "clicked")
					}
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

export function ViewerHistoryHarness() {
	const ready = useHostedSandboxBackend({ accessMode: "shared-viewer" });
	useEffect(() => {
		if (!ready) return;
		resetVaultAccessForTests({
			kind: "shared",
			access: {
				subject: "u_marco",
				grants: [{ scope: "*", role: "viewer" }],
			},
		});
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

export function SharedNoteGoneHarness({ controls }: { controls: ControlMap }) {
	const reader = controls.reader === "visitor" ? "visitor" : "guest";
	const ready = useHostedSandboxBackend({ accessMode: "shared-editor" });
	return (
		<SandboxStageFrame layout="full">
			{ready && <SharedNoteGone reader={reader} locale="en" />}
		</SandboxStageFrame>
	);
}

export function SharedStartHarness({ controls }: { controls: ControlMap }) {
	const hasVault = controls.hasOwnVault === true;
	const ready = useHostedSandboxBackend({
		accountPreset: hasVault ? "active" : "no-vault",
		emptyIncoming: true,
	});
	return (
		<SandboxStageFrame layout="full">
			{ready && <SharedStart />}
		</SandboxStageFrame>
	);
}

export function InvitationWelcomeHarness({
	controls,
}: {
	controls: ControlMap;
}) {
	const scope = controls.scope === "vault" ? "vault" : "note";
	useEffect(() => {
		resetAcceptedInvitationForTests();
		window.history.replaceState(null, "", `?welcome=${scope}`);
		resetVaultAccessForTests({
			kind: "shared",
			access: {
				subject: "u_clara",
				grants: [{ scope: "roadmap/q1-architecture.md", role: "editor" }],
			},
		});
		return () => {
			window.history.replaceState(null, "", window.location.pathname);
		};
	}, [scope]);

	return (
		<SandboxStageFrame layout="workspace-bar">
			<div className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2 text-xs">
				<span className="font-medium">Q1 Architecture Roadmap</span>
				<SharedRoleBadge notePath="roadmap/q1-architecture.md" locale="en" />
			</div>
			<InvitationWelcome key={scope} locale="en" />
		</SandboxStageFrame>
	);
}

export function OnboardingNoVaultHarness() {
	const ready = useHostedSandboxBackend({
		accountPreset: "no-vault",
		accessMode: "shared-editor",
	});
	const [activePath, setActivePath] = useState<string | null>(
		"roadmap/q1-architecture.md",
	);
	const entries = createSimpleVaultEntries(createWebVaultMarkdownFiles());

	useEffect(() => {
		if (!ready) return;
		resetAccountForTests({
			status: "ready",
			account: createWebAccount("no-vault"),
		});
	}, [ready]);

	return (
		<SandboxStageFrame layout="full">
			{ready && (
				<div className="flex h-full">
					<div className="w-80 border-r border-[var(--border-subtle)]">
						<SharedNotesList
							entries={entries}
							activePath={activePath}
							onOpenNote={(entry) => {
								setActivePath(entry.path);
								emitSandboxEvent("shared-list:open", entry.title);
							}}
							onOpenSettings={() =>
								emitSandboxEvent("shared-list:settings", "open")
							}
							locale="en"
						/>
					</div>
					<div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
						<h2 className="text-base font-semibold text-[var(--text-heading)]">
							{entries.find((e) => e.path === activePath)?.title ??
								"Shared note"}
						</h2>
						<p className="mt-2 max-w-md text-xs text-[var(--text-secondary)]">
							Select any shared note on the left or click the button below the
							list to start your own vault.
						</p>
					</div>
				</div>
			)}
		</SandboxStageFrame>
	);
}

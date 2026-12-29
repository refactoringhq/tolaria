import { Clock, CreditCard, Lock, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { AccentColorPicker } from "@/components/AccentColorPicker";
import { LinkVisitorPill } from "@/components/shared-notes/LinkVisitorPill";
import { SharedRoleBadge } from "@/components/shared-notes/SharedRoleBadge";
import { SharedWithMeDialog } from "@/components/sharing/SharedWithMeDialog";
import { VaultMenuTrigger } from "@/components/status-bar/VaultMenuTrigger";
import { Button } from "@/components/ui/button";
import { ConflictCopyNotice } from "@/components/web-chrome/ConflictCopyNotice";
import { ReadOnlyPill } from "@/components/web-chrome/ReadOnlyPill";
import {
	NoticeAction,
	NoticeLink,
	WebNoticeBar,
} from "@/components/web-chrome/WebNoticeBar";
import { refreshSharing } from "@/lib/sharing/sharingStore";
import { resetVaultAccessForTests } from "@/lib/sharing/vaultAccess";
import { type ControlMap, emitSandboxEvent } from "./sandboxBridge.ts";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";
import { installVirtualHostedBackend } from "./virtualBackend.ts";

export function WebNoticeBarStory({ controls }: { controls: ControlMap }) {
	const tone = String(controls.tone ?? "info") as
		| "info"
		| "warning"
		| "danger"
		| "quiet";
	const iconMap = {
		info: Clock,
		warning: CreditCard,
		danger: Lock,
		quiet: WarningCircle,
	};
	return (
		<SandboxStageFrame layout="workspace-bar">
			<WebNoticeBar
				tone={tone}
				icon={iconMap[tone]}
				action={
					tone === "quiet" ? undefined : (
						<>
							{tone === "danger" && (
								<NoticeLink
									onClick={() => emitSandboxEvent("notice:link", "Export")}
								>
									Export
								</NoticeLink>
							)}
							<NoticeAction
								onClick={() => emitSandboxEvent("notice:action", tone)}
							>
								{tone === "warning" ? "Update card" : "Manage plan"}
							</NoticeAction>
						</>
					)
				}
				close={
					tone === "info"
						? {
								label: "Dismiss",
								onClose: () => emitSandboxEvent("notice:dismiss", tone),
							}
						: undefined
				}
			>
				{tone === "warning"
					? "Your card was declined. We will retry on 31 December."
					: tone === "danger"
						? "Your subscription ended. Your vault stays read-only until 22 January."
						: tone === "quiet"
							? "Alice's subscription ended. You can read these notes until 22 January."
							: "Your 14-day trial ends in 2 days. First payment is €96/year."}
			</WebNoticeBar>
		</SandboxStageFrame>
	);
}

export function ReadOnlyPillStory() {
	return (
		<SandboxStageFrame layout="centered">
			<ReadOnlyPill locale="en" />
		</SandboxStageFrame>
	);
}

export function ConflictNoticeStory({ offline = false }: { offline?: boolean }) {
	return (
		<SandboxStageFrame layout="workspace-bar">
			<ConflictCopyNotice
				conflictCopy={
					offline
						? "roadmap/q1-architecture (offline).md"
						: "roadmap/q1-architecture (conflict 2026-12-28).md"
				}
				message={offline ? "collab.conflictCopy" : undefined}
				locale="en"
			/>
		</SandboxStageFrame>
	);
}

export function SharedWithMeStory() {
	const [open, setOpen] = useState(true);
	const [ready, setReady] = useState(false);
	useEffect(() => {
		const teardown = installVirtualHostedBackend({});
		void refreshSharing().then(() => setReady(true));
		return teardown;
	}, []);
	return (
		<SandboxStageFrame layout="centered">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setOpen(true)}
			>
				Reopen Shared With Me
			</Button>
			{ready && (
				<SharedWithMeDialog
					open={open}
					onOpenChange={setOpen}
					onShareVault={() => emitSandboxEvent("shared-with-me", "share-vault")}
					locale="en"
				/>
			)}
		</SandboxStageFrame>
	);
}

export function LinkVisitorPillStory() {
	return (
		<SandboxStageFrame layout="centered">
			<LinkVisitorPill locale="en" />
		</SandboxStageFrame>
	);
}

export function SharedRoleBadgeStory({ controls }: { controls: ControlMap }) {
	const role = controls.role === "viewer" ? "viewer" : "editor";
	useEffect(() => {
		resetVaultAccessForTests({
			kind: "shared",
			access: {
				subject: "u_clara",
				grants: [{ scope: "roadmap/q1-architecture.md", role }],
			},
		});
	}, [role]);
	return (
		<SandboxStageFrame layout="centered">
			<div className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-5">
				<span className="text-sm font-medium">Q1 Architecture Roadmap</span>
				<SharedRoleBadge notePath="roadmap/q1-architecture.md" locale="en" />
			</div>
		</SandboxStageFrame>
	);
}

export function VaultTriggerStory({ controls }: { controls: ControlMap }) {
	return (
		<SandboxStageFrame layout="centered">
			<div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-sidebar)] p-3">
				<VaultMenuTrigger
					vaultLabel={String(controls.label ?? "Product Notes")}
					onClick={() => emitSandboxEvent("vault-trigger:click", "open")}
				/>
			</div>
		</SandboxStageFrame>
	);
}

export function AccentPickerStory({ controls }: { controls: ControlMap }) {
	const [color, setColor] = useState<string | null>("blue");
	const indicator = controls.indicator === "check" ? "check" : "border";
	return (
		<SandboxStageFrame layout="centered">
			<div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-6">
				<AccentColorPicker
					selectedColor={color}
					indicator={indicator}
					onSelectColor={(next) => {
						setColor(next);
						emitSandboxEvent("accent-color:select", next);
					}}
				/>
			</div>
		</SandboxStageFrame>
	);
}

import { type ReactNode, useState } from "react";
import { CommitDialog } from "@/components/CommitDialog";
import { CommandPalette } from "@/components/CommandPalette";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { CreateNoteDialog } from "@/components/CreateNoteDialog";
import { CreateTypeDialog } from "@/components/CreateTypeDialog";
import { CreateViewDialog } from "@/components/CreateViewDialog";
import { DiffView } from "@/components/DiffView";
import { McpSetupDialog } from "@/components/McpSetupDialog";
import { PulseView } from "@/components/PulseView";
import { QuickOpenPalette } from "@/components/QuickOpenPalette";
import { SettingsPanel } from "@/components/SettingsPanel";
import { Button } from "@/components/ui/button";
import { resolvePlatformCapabilities } from "@/lib/platformCapabilities";
import {
	createDesktopCommands,
	createDesktopSettings,
	createDesktopVaultEntries,
	createDesktopVaultOptions,
	SAMPLE_GIT_DIFF,
} from "./fixtures/desktopFixtures.ts";
import { type ControlMap, emitSandboxEvent } from "./sandboxBridge.ts";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";

function ReopenButton({
	label,
	onReopen,
}: {
	label: string;
	onReopen: () => void;
}) {
	return (
		<Button type="button" variant="outline" size="sm" onClick={onReopen}>
			Reopen {label}
		</Button>
	);
}

function ModalReopenShell({
	label,
	children,
}: {
	label: string;
	children: (open: boolean, close: () => void) => ReactNode;
}) {
	const [open, setOpen] = useState(true);
	const close = () => {
		setOpen(false);
		emitSandboxEvent("dialog:close", label);
	};
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label={label} onReopen={() => setOpen(true)} />
			{children(open, close)}
		</SandboxStageFrame>
	);
}

export function QuickOpenHarness() {
	const [open, setOpen] = useState(true);
	const entries = createDesktopVaultEntries();
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="Quick Open" onReopen={() => setOpen(true)} />
			<QuickOpenPalette
				open={open}
				entries={entries}
				onSelect={(entry) => emitSandboxEvent("quick-open:select", entry.title)}
				onCreateNote={(title) => emitSandboxEvent("quick-open:create", title)}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "QuickOpenPalette");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function CommandPaletteHarness() {
	const [open, setOpen] = useState(true);
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="Command Palette" onReopen={() => setOpen(true)} />
			<CommandPalette
				open={open}
				commands={createDesktopCommands()}
				entries={createDesktopVaultEntries()}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "CommandPalette");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function CreateNoteHarness({ controls }: { controls: ControlMap }) {
	const [open, setOpen] = useState(true);
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="Create Note" onReopen={() => setOpen(true)} />
			<CreateNoteDialog
				open={open}
				defaultType={String(controls.defaultType ?? "Note")}
				customTypes={["Recipe", "Book", "ADR"]}
				onCreate={(title, type) =>
					emitSandboxEvent("create-note", `${title} (${type})`)
				}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "CreateNoteDialog");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function CreateTypeHarness() {
	return (
		<ModalReopenShell label="CreateTypeDialog">
			{(open, close) => (
				<CreateTypeDialog
					open={open}
					initialName="Decision"
					onCreate={(name) => {
						emitSandboxEvent("create-type", name);
						return true;
					}}
					onClose={close}
				/>
			)}
		</ModalReopenShell>
	);
}

export function CreateViewHarness() {
	return (
		<ModalReopenShell label="CreateViewDialog">
			{(open, close) => (
				<CreateViewDialog
					open={open}
					availableFields={[
						"type",
						"status",
						"owner",
						"favorite",
						"archived",
					]}
					onCreate={(def) => {
						emitSandboxEvent("create-view", def.name);
						return true;
					}}
					onClose={close}
				/>
			)}
		</ModalReopenShell>
	);
}

export function GitChangesHarness() {
	return (
		<SandboxStageFrame layout="full">
			<DiffView diff={SAMPLE_GIT_DIFF} />
		</SandboxStageFrame>
	);
}

export function GitPulseHarness() {
	return (
		<SandboxStageFrame layout="full">
			<PulseView
				vaultPath="/Users/alice/Vaults/demo-vault-v2"
				onOpenNote={(path, hash) =>
					emitSandboxEvent("pulse:open-note", `${path} (${hash ?? "head"})`)
				}
			/>
		</SandboxStageFrame>
	);
}

export function CommitDialogHarness({ controls }: { controls: ControlMap }) {
	const [open, setOpen] = useState(true);
	const mode = controls.commitMode === "local" ? "local" : "push";
	const modifiedCount = Number(controls.modifiedCount ?? 3);
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="Commit Dialog" onReopen={() => setOpen(true)} />
			<CommitDialog
				open={open}
				modifiedCount={modifiedCount}
				commitMode={mode}
				authorIdentity={{
					name: "Alice Rossi",
					email: "alice@example.com",
					source: "global",
					warning: controls.showWarning ? "local_overrides_global" : null,
				}}
				suggestedMessage="docs: update Q1 architecture roadmap"
				onGenerateMessage={async () => {
					emitSandboxEvent("commit:generate", "AI message generated");
					return "docs: add live interactive catalog milestones";
				}}
				onCommit={(msg) => {
					emitSandboxEvent("commit:submit", msg);
					setOpen(false);
				}}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "CommitDialog");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function McpSetupHarness({ controls }: { controls: ControlMap }) {
	const [open, setOpen] = useState(true);
	const installed = controls.installed === true;
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="MCP Setup" onReopen={() => setOpen(true)} />
			<McpSetupDialog
				open={open}
				status={installed ? "installed" : "not_installed"}
				busyAction={null}
				manualConfigSnippet={JSON.stringify(
					{
						mcpServers: {
							tolaria: { command: "tolaria-mcp", args: ["--vault", "active"] },
						},
					},
					null,
					2,
				)}
				onConnect={() => emitSandboxEvent("mcp:connect", "clicked")}
				onDisconnect={() => emitSandboxEvent("mcp:disconnect", "clicked")}
				onCopyManualConfig={() =>
					emitSandboxEvent("mcp:copy", "manual JSON copied")
				}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "McpSetupDialog");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function DesktopSettingsHarness({ section }: { section: string | null }) {
	const [open, setOpen] = useState(true);
	const [settings, setSettings] = useState(createDesktopSettings);
	return (
		<SandboxStageFrame layout="full">
			<div className="flex h-full items-center justify-center">
				<ReopenButton label="Desktop Settings" onReopen={() => setOpen(true)} />
			</div>
			<SettingsPanel
				open={open}
				settings={settings}
				initialSectionId={section}
				vaults={createDesktopVaultOptions()}
				vaultPath="/Users/alice/Vaults/demo-vault-v2"
				isGitVault
				platformCapabilities={resolvePlatformCapabilities("tauri")}
				onSave={(next) => {
					setSettings(next);
					emitSandboxEvent("settings:save", `theme=${next.theme_mode}`);
				}}
				onClose={() => {
					setOpen(false);
					emitSandboxEvent("dialog:close", "SettingsPanel");
				}}
			/>
		</SandboxStageFrame>
	);
}

export function DesktopConfirmDeleteHarness({
	controls,
}: {
	controls: ControlMap;
}) {
	const [open, setOpen] = useState(true);
	const noteTitle = String(controls.noteTitle ?? "Build Tolaria App");
	return (
		<SandboxStageFrame layout="centered">
			<ReopenButton label="Delete Dialog" onReopen={() => setOpen(true)} />
			<ConfirmDeleteDialog
				open={open}
				title={`Delete "${noteTitle}"?`}
				message="This permanently removes the file from disk and cannot be undone."
				confirmLabel="Delete permanently"
				onConfirm={() => {
					emitSandboxEvent("delete:confirm", noteTitle);
					setOpen(false);
				}}
				onCancel={() => {
					emitSandboxEvent("delete:cancel", noteTitle);
					setOpen(false);
				}}
			/>
		</SandboxStageFrame>
	);
}

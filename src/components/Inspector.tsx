import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useInspectorFocusBoundary } from "../hooks/editorFocusOwnership";
import type { FrontmatterOpOptions } from "../hooks/frontmatterOps";
import type { AppLocale } from "../lib/i18n";
import type { GitCommit, VaultEntry, WorkspaceIdentity } from "../types";
import {
	detectFrontmatterState,
	detectFrontmatterWarnings,
	parseFrontmatter,
} from "../utils/frontmatter";
import { ValidFrontmatterPanels } from "./InspectorFrontmatterPanels";
import {
	BacklinksPanel,
	GitHistoryPanel,
	InstancesPanel,
	NoteInfoPanel,
	ReferencedByPanel,
} from "./InspectorPanels";
import {
	EmptyInspector,
	InitializePropertiesPrompt,
	InspectorHeader,
	InvalidFrontmatterNotice,
} from "./inspector/InspectorChrome";
import { useBacklinks, useReferencedBy } from "./inspector/useInspectorData";
import { useInspectorPropertyActions } from "./inspector/useInspectorPropertyActions";
import { Separator } from "./ui/separator";

export type FrontmatterScalar = string | number | boolean | null;
export type FrontmatterValue = FrontmatterScalar | FrontmatterScalar[];

const INSPECTOR_REFERENCE_DELAY_MS = 150;

interface InspectorProps {
	collapsed: boolean;
	onToggle: () => void;
	entry: VaultEntry | null;
	content: string | null;
	entries: VaultEntry[];
	gitHistory: GitCommit[];
	vaultPath?: string;
	onNavigate: (target: string) => void;
	onViewCommitDiff?: (commitHash: string, path?: string) => void;
	onUpdateFrontmatter?: (
		path: string,
		key: string,
		value: FrontmatterValue,
		options?: FrontmatterOpOptions,
	) => Promise<void>;
	onDeleteProperty?: (
		path: string,
		key: string,
		options?: FrontmatterOpOptions,
	) => Promise<void>;
	onAddProperty?: (
		path: string,
		key: string,
		value: FrontmatterValue,
		options?: FrontmatterOpOptions,
	) => Promise<void>;
	onCreateMissingType?: (
		path: string,
		missingType: string,
		nextTypeName: string,
	) => Promise<boolean | undefined>;
	onCreateAndOpenNote?: (title: string) => Promise<boolean>;
	onChangeWorkspace?: (
		entry: VaultEntry,
		workspace: WorkspaceIdentity,
	) => Promise<void> | void;
	onInitializeProperties?: (path: string) => void;
	onToggleRawEditor?: () => void;
	workspaces?: WorkspaceIdentity[];
	locale?: AppLocale;
}

function buildTypeEntryMap(entries: VaultEntry[]): Record<string, VaultEntry> {
	const map: Record<string, VaultEntry> = {};
	for (const candidate of entries) {
		if (candidate.isA === "Type") map[candidate.title] = candidate;
	}
	return map;
}

function supportsFrontmatter(entry: VaultEntry): boolean {
	return entry.fileKind === undefined || entry.fileKind === "markdown";
}

interface DeferredInspectorReferenceKey {
	entries: VaultEntry[];
	entry: VaultEntry;
}

function scheduleInspectorReferences(callback: () => void): () => void {
	const requestIdle =
		typeof window !== "undefined"
			? window.requestIdleCallback?.bind(window)
			: undefined;
	if (typeof requestIdle === "function") {
		const id = requestIdle(callback, { timeout: 1_000 });
		return () => window.cancelIdleCallback?.(id);
	}

	const id = window.setTimeout(callback, INSPECTOR_REFERENCE_DELAY_MS);
	return () => window.clearTimeout(id);
}

function useDeferredInspectorReferences(
	entry: VaultEntry,
	entries: VaultEntry[],
): DeferredInspectorReferenceKey | null {
	const [readyFor, setReadyFor] =
		useState<DeferredInspectorReferenceKey | null>(null);

	useEffect(() => {
		let cancelled = false;
		const cancel = scheduleInspectorReferences(() => {
			if (!cancelled) setReadyFor({ entries, entry });
		});

		return () => {
			cancelled = true;
			cancel();
		};
	}, [entries, entry]);

	return readyFor?.entry.path === entry.path ? readyFor : null;
}

function InspectorReferencePanels({
	entries,
	entry,
	onNavigate,
	typeEntryMap,
}: {
	entries: VaultEntry[];
	entry: VaultEntry;
	onNavigate: (target: string) => void;
	typeEntryMap: Record<string, VaultEntry>;
}) {
	const referencedBy = useReferencedBy(entry, entries);
	const backlinks = useBacklinks(entry, entries, referencedBy);

	return (
		<>
			<InstancesPanel
				entry={entry}
				entries={entries}
				typeEntryMap={typeEntryMap}
				onNavigate={onNavigate}
			/>
			<ReferencedByPanel
				items={referencedBy}
				typeEntryMap={typeEntryMap}
				onNavigate={onNavigate}
			/>
			{backlinks.length > 0 && <Separator />}
			<BacklinksPanel backlinks={backlinks} onNavigate={onNavigate} />
		</>
	);
}

function DeferredInspectorReferencePanels(props: {
	entries: VaultEntry[];
	entry: VaultEntry;
	onNavigate: (target: string) => void;
	typeEntryMap: Record<string, VaultEntry>;
}) {
	const deferred = useDeferredInspectorReferences(props.entry, props.entries);
	if (!deferred) return null;

	return (
		<InspectorReferencePanels
			{...props}
			entries={deferred.entries}
			entry={deferred.entry}
		/>
	);
}

type PrimaryInspectorPanelOptions = {
	entry: VaultEntry;
	frontmatterState: ReturnType<typeof detectFrontmatterState>;
	frontmatter: ReturnType<typeof parseFrontmatter>;
	entries: VaultEntry[];
	typeEntryMap: Record<string, VaultEntry>;
	vaultPath?: string;
	onNavigate: (target: string) => void;
	onToggleRawEditor?: () => void;
	onInitializeProperties?: (path: string) => void;
	onCreateAndOpenNote?: (title: string) => Promise<boolean>;
	onUpdateProperty?: (key: string, value: FrontmatterValue) => void;
	onUpdatePropertyAfterCreate?: (key: string, value: FrontmatterValue) => void;
	onDeleteProperty?: (key: string) => void;
	onAddProperty?: (key: string, value: FrontmatterValue) => void;
	onAddPropertyAfterCreate?: (key: string, value: FrontmatterValue) => void;
	onCreateMissingType?: (typeName: string) => Promise<boolean | undefined>;
	onChangeWorkspace?: (
		entry: VaultEntry,
		workspace: WorkspaceIdentity,
	) => Promise<void> | void;
	workspaces?: WorkspaceIdentity[];
	locale: AppLocale;
};

function ValidInspectorFrontmatter({
	options,
}: {
	options: PrimaryInspectorPanelOptions;
}) {
	return (
		<ValidFrontmatterPanels
			entry={options.entry}
			entries={options.entries}
			frontmatter={options.frontmatter}
			typeEntryMap={options.typeEntryMap}
			vaultPath={options.vaultPath}
			onNavigate={options.onNavigate}
			onCreateAndOpenNote={options.onCreateAndOpenNote}
			onUpdateProperty={options.onUpdateProperty}
			onUpdatePropertyAfterCreate={options.onUpdatePropertyAfterCreate}
			onDeleteProperty={options.onDeleteProperty}
			onAddProperty={options.onAddProperty}
			onAddPropertyAfterCreate={options.onAddPropertyAfterCreate}
			onCreateMissingType={options.onCreateMissingType}
			onChangeWorkspace={options.onChangeWorkspace}
			workspaces={options.workspaces}
			locale={options.locale}
		/>
	);
}

function PrimaryInspectorPanel(options: PrimaryInspectorPanelOptions) {
	const {
		entry,
		frontmatterState,
		onToggleRawEditor,
		onInitializeProperties,
		locale,
	} = options;
	if (frontmatterState === "valid") {
		return <ValidInspectorFrontmatter options={options} />;
	}

	if (frontmatterState === "invalid") {
		return onToggleRawEditor ? (
			<InvalidFrontmatterNotice locale={locale} onFix={onToggleRawEditor} />
		) : null;
	}

	return onInitializeProperties ? (
		<InitializePropertiesPrompt
			locale={locale}
			onClick={() => onInitializeProperties(entry.path)}
		/>
	) : null;
}

function renderInspectorFrontmatter(options: {
	entry: VaultEntry;
	entries: VaultEntry[];
	frontmatterState: ReturnType<typeof detectFrontmatterState>;
	frontmatter: ReturnType<typeof parseFrontmatter>;
	typeEntryMap: Record<string, VaultEntry>;
	vaultPath?: string;
	onNavigate: (target: string) => void;
	onToggleRawEditor?: () => void;
	onInitializeProperties?: (path: string) => void;
	onCreateAndOpenNote?: (title: string) => Promise<boolean>;
	propertyActions: ReturnType<typeof useInspectorPropertyActions>;
	onChangeWorkspace?: InspectorProps["onChangeWorkspace"];
	workspaces?: WorkspaceIdentity[];
	locale: AppLocale;
}) {
	const { entry, entries, frontmatterState, frontmatter, typeEntryMap } =
		options;
	const actions = options.propertyActions;
	return (
		<>
			{supportsFrontmatter(entry) && (
				<PrimaryInspectorPanel
					entry={entry}
					frontmatterState={frontmatterState}
					frontmatter={frontmatter}
					entries={entries}
					typeEntryMap={typeEntryMap}
					vaultPath={options.vaultPath}
					onNavigate={options.onNavigate}
					onToggleRawEditor={options.onToggleRawEditor}
					onInitializeProperties={options.onInitializeProperties}
					onCreateAndOpenNote={options.onCreateAndOpenNote}
					onUpdateProperty={actions.handleUpdateProperty}
					onUpdatePropertyAfterCreate={actions.handleUpdatePropertyAfterCreate}
					onDeleteProperty={actions.handleDeleteProperty}
					onAddProperty={actions.handleAddProperty}
					onAddPropertyAfterCreate={actions.handleAddPropertyAfterCreate}
					onCreateMissingType={actions.handleCreateMissingType}
					onChangeWorkspace={options.onChangeWorkspace}
					workspaces={options.workspaces}
					locale={options.locale}
				/>
			)}
			<DeferredInspectorReferencePanels
				entries={entries}
				entry={entry}
				onNavigate={options.onNavigate}
				typeEntryMap={typeEntryMap}
			/>
		</>
	);
}

function renderInspectorHistory(options: {
	entry: VaultEntry;
	content: string | null;
	gitHistory: GitCommit[];
	onViewCommitDiff?: InspectorProps["onViewCommitDiff"];
	locale: AppLocale;
}) {
	const { entry, content, gitHistory, onViewCommitDiff, locale } = options;
	return (
		<>
			<Separator />
			<NoteInfoPanel entry={entry} content={content} locale={locale} />
			{gitHistory.length > 0 && <Separator />}
			<GitHistoryPanel
				commits={gitHistory}
				path={entry.path}
				onViewCommitDiff={(commitHash, path) =>
					onViewCommitDiff?.(commitHash, path)
				}
			/>
		</>
	);
}

function InspectorBody(
	options: Omit<InspectorProps, "collapsed" | "onToggle">,
) {
	const {
		entry,
		entries,
		content,
		gitHistory,
		vaultPath,
		onNavigate,
		onViewCommitDiff,
		onUpdateFrontmatter,
		onDeleteProperty,
		onAddProperty,
		onCreateMissingType,
		onChangeWorkspace,
		onCreateAndOpenNote,
		onInitializeProperties,
		onToggleRawEditor,
		workspaces,
		locale = "en",
	} = options;
	const frontmatter = useMemo(() => parseFrontmatter(content), [content]);
	const frontmatterState = useMemo(
		() => detectFrontmatterState(content),
		[content],
	);
	const typeEntryMap = useMemo(() => buildTypeEntryMap(entries), [entries]);
	const {
		handleUpdateProperty,
		handleUpdatePropertyAfterCreate,
		handleDeleteProperty,
		handleAddProperty,
		handleAddPropertyAfterCreate,
		handleCreateMissingType,
	} = useInspectorPropertyActions({
		entry,
		onUpdateFrontmatter,
		onDeleteProperty,
		onAddProperty,
		onCreateMissingType,
	});

	if (!entry) {
		return <EmptyInspector locale={locale} />;
	}

	return (
		<>
			{renderInspectorFrontmatter({
				entry,
				entries,
				frontmatterState,
				frontmatter,
				typeEntryMap,
				vaultPath,
				onNavigate,
				onToggleRawEditor,
				onInitializeProperties,
				onCreateAndOpenNote,
				propertyActions: {
					handleUpdateProperty,
					handleUpdatePropertyAfterCreate,
					handleDeleteProperty,
					handleAddProperty,
					handleAddPropertyAfterCreate,
					handleCreateMissingType,
				},
				onChangeWorkspace,
				workspaces,
				locale,
			})}
			{renderInspectorHistory({
				entry,
				content,
				gitHistory,
				onViewCommitDiff,
				locale,
			})}
		</>
	);
}

export function Inspector({
	collapsed,
	onToggle,
	...bodyProps
}: InspectorProps) {
	const inspectorRef = useRef<HTMLElement | null>(null);
	useInspectorFocusBoundary(inspectorRef);
	const frontmatterWarnings = useMemo(
		() => detectFrontmatterWarnings(bodyProps.content),
		[bodyProps.content],
	);

	return (
		<aside
			ref={inspectorRef}
			className={cn(
				"flex flex-1 flex-col overflow-hidden border-l border-border bg-background text-foreground transition-[width] duration-200",
				collapsed && "!w-10 !min-w-10",
			)}
		>
			<InspectorHeader
				collapsed={collapsed}
				frontmatterWarnings={frontmatterWarnings}
				locale={bodyProps.locale}
				onToggle={onToggle}
				onOpenRawEditor={bodyProps.onToggleRawEditor}
			/>
			{!collapsed && (
				<div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3">
					<InspectorBody {...bodyProps} />
				</div>
			)}
		</aside>
	);
}

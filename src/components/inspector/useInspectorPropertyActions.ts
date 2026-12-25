import { useCallback, useEffect, useMemo } from "react";
import { isUntitledPath } from "../../hooks/editorTabContent";
import type { FrontmatterOpOptions } from "../../hooks/frontmatterOps";
import type { VaultEntry } from "../../types";
import { notePathsMatch } from "../../utils/notePathIdentity";

type FrontmatterValue =
	| string
	| number
	| boolean
	| (string | number | boolean | null)[]
	| null;
type ReplayMutation = (entry: VaultEntry) => Promise<unknown>;

const PATH_CHANGE_REPLAY_WINDOW_MS = 5_000;

interface PendingPathChangeReplay {
	createdAt: number | null;
	path: string;
	replay: ReplayMutation;
	title: string;
	timeout: ReturnType<typeof setTimeout>;
}

let pendingPathChangeReplay: PendingPathChangeReplay | null = null;

function clearPendingPathChangeReplay(): void {
	const pending = pendingPathChangeReplay;
	pendingPathChangeReplay = null;
	if (pending) clearTimeout(pending.timeout);
}

function schedulePathChangeReplay(
	entry: VaultEntry,
	replay: ReplayMutation,
): void {
	clearPendingPathChangeReplay();
	const timeout = setTimeout(() => {
		if (pendingPathChangeReplay?.replay === replay)
			pendingPathChangeReplay = null;
	}, PATH_CHANGE_REPLAY_WINDOW_MS);
	pendingPathChangeReplay = {
		createdAt: entry.createdAt,
		path: entry.path,
		replay,
		title: entry.title,
		timeout,
	};
}

function replayMatchesEntry(
	pending: PendingPathChangeReplay,
	entry: VaultEntry,
): boolean {
	const creationTimeMatches =
		pending.createdAt !== null &&
		entry.createdAt !== null &&
		pending.createdAt === entry.createdAt;
	return (
		pending.title === entry.title &&
		(creationTimeMatches || isUntitledPath(pending.path))
	);
}

interface InspectorPropertyActionsConfig {
	entry: VaultEntry | null;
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
}

function activeEntryOptions(entry: VaultEntry): FrontmatterOpOptions {
	return { requireActivePath: entry.path };
}

type ScheduleReplay = (entry: VaultEntry, replay: ReplayMutation) => void;
type EntryOptions = (entry: VaultEntry) => FrontmatterOpOptions | undefined;
type EntryMutation<Args extends unknown[]> = (
	target: VaultEntry,
	...args: Args
) => Promise<void>;
type ValueAction = InspectorPropertyActionsConfig["onUpdateFrontmatter"];
type DeleteAction = InspectorPropertyActionsConfig["onDeleteProperty"];
type MissingTypeAction = InspectorPropertyActionsConfig["onCreateMissingType"];

function bindEntryMutation<Args extends unknown[]>(
	entry: VaultEntry | null,
	mutate: EntryMutation<Args> | undefined,
	scheduleReplay: ScheduleReplay,
) {
	if (!entry || !mutate) return undefined;
	return (...args: Args) => {
		scheduleReplay(entry, (nextEntry) => mutate(nextEntry, ...args));
		return mutate(entry, ...args);
	};
}

function valueMutation(
	action: ValueAction,
	options: EntryOptions = activeEntryOptions,
): EntryMutation<[string, FrontmatterValue]> | undefined {
	if (!action) return undefined;
	return (target, key, value) =>
		action(target.path, key, value, options(target));
}

function deleteMutation(
	action: DeleteAction,
): EntryMutation<[string]> | undefined {
	if (!action) return undefined;
	return (target, key) => action(target.path, key, activeEntryOptions(target));
}

function bindMissingTypeAction(
	entry: VaultEntry | null,
	action: MissingTypeAction,
) {
	if (!entry?.isA || !action) return undefined;
	const { path, isA: missingType } = entry;
	return (nextTypeName: string) => action(path, missingType, nextTypeName);
}

function getReplayAfterPathChange(
	entry: VaultEntry | null,
	pending: PendingPathChangeReplay | null,
): { entry: VaultEntry; pending: PendingPathChangeReplay } | undefined {
	if (!entry || !pending) return undefined;
	if (!replayMatchesEntry(pending, entry)) return undefined;
	if (notePathsMatch(entry.path, pending.path)) return undefined;
	return { entry, pending };
}

function usePathChangeMutationReplay(entry: VaultEntry | null) {
	useEffect(() => {
		const replay = getReplayAfterPathChange(entry, pendingPathChangeReplay);
		if (!replay) return;
		const { entry: nextEntry, pending } = replay;
		clearPendingPathChangeReplay();
		setTimeout(() => {
			void pending.replay(nextEntry).catch((error) => {
				console.error(
					"Failed to replay property mutation after note rename:",
					error,
				);
			});
		}, 0);
	}, [entry]);

	return useCallback(
		(currentEntry: VaultEntry, replay: ReplayMutation) =>
			schedulePathChangeReplay(currentEntry, replay),
		[],
	);
}

const WITHOUT_ACTIVE_PATH: EntryOptions = () => undefined;

function useValueActionPair(
	entry: VaultEntry | null,
	action: ValueAction,
	scheduleReplay: ScheduleReplay,
) {
	const handle = useMemo(
		() => bindEntryMutation(entry, valueMutation(action), scheduleReplay),
		[entry, action, scheduleReplay],
	);
	const handleAfterCreate = useMemo(
		() =>
			bindEntryMutation(
				entry,
				valueMutation(action, WITHOUT_ACTIVE_PATH),
				scheduleReplay,
			),
		[entry, action, scheduleReplay],
	);
	return [handle, handleAfterCreate] as const;
}

export function useInspectorPropertyActions({
	entry,
	onUpdateFrontmatter,
	onDeleteProperty,
	onAddProperty,
	onCreateMissingType,
}: InspectorPropertyActionsConfig) {
	const schedulePathChangeReplay = usePathChangeMutationReplay(entry);
	const [handleUpdateProperty, handleUpdatePropertyAfterCreate] =
		useValueActionPair(entry, onUpdateFrontmatter, schedulePathChangeReplay);
	const [handleAddProperty, handleAddPropertyAfterCreate] = useValueActionPair(
		entry,
		onAddProperty,
		schedulePathChangeReplay,
	);
	const handleDeleteProperty = useMemo(
		() =>
			bindEntryMutation(
				entry,
				deleteMutation(onDeleteProperty),
				schedulePathChangeReplay,
			),
		[entry, onDeleteProperty, schedulePathChangeReplay],
	);
	const handleCreateMissingType = useMemo(
		() => bindMissingTypeAction(entry, onCreateMissingType),
		[entry, onCreateMissingType],
	);

	return {
		handleUpdateProperty,
		handleUpdatePropertyAfterCreate,
		handleDeleteProperty,
		handleAddProperty,
		handleAddPropertyAfterCreate,
		handleCreateMissingType,
	};
}

import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

export interface CommitDiffRequest {
	requestId: number;
	path: string;
	commitHash?: string | null;
}

export interface CommitDiffTarget {
	path: string;
	commitHash: string;
}

export const COMMIT_DIFF_TARGET_REQUEST_EVENT =
	"tolaria:commit-diff-target-request";

export function requestCommitDiffTarget(target: CommitDiffTarget) {
	if (typeof window === "undefined") return;
	window.dispatchEvent(
		new CustomEvent<CommitDiffTarget>(COMMIT_DIFF_TARGET_REQUEST_EVENT, {
			detail: target,
		}),
	);
}

interface UseDiffModeParams {
	activeTabPath: string | null;
	onLoadDiff?: (path: string) => Promise<string>;
	onLoadDiffAtCommit?: (path: string, commitHash: string) => Promise<string>;
	pendingCommitDiffRequest?: CommitDiffRequest | null;
	onPendingCommitDiffHandled?: (requestId: number) => void;
}

interface DiffStateSetters {
	setDiffMode: Dispatch<SetStateAction<boolean>>;
	setDiffContent: Dispatch<SetStateAction<string | null>>;
	setDiffLoading: Dispatch<SetStateAction<boolean>>;
	setDiffPath: Dispatch<SetStateAction<string | null>>;
}

type DiffLoadCancellation = { current: boolean };

function useDiffLoadCancellation() {
	const activeDiffLoadRef = useRef<DiffLoadCancellation | null>(null);

	const cancelActiveDiffLoad = useCallback(() => {
		if (!activeDiffLoadRef.current) return;
		activeDiffLoadRef.current.current = true;
		activeDiffLoadRef.current = null;
	}, []);

	const createDiffLoadCancellation = useCallback(() => {
		cancelActiveDiffLoad();
		const cancellation = { current: false };
		activeDiffLoadRef.current = cancellation;
		return cancellation;
	}, [cancelActiveDiffLoad]);

	const clearDiffLoadCancellation = useCallback(
		(cancellation: DiffLoadCancellation) => {
			if (activeDiffLoadRef.current === cancellation) {
				activeDiffLoadRef.current = null;
			}
		},
		[],
	);

	return {
		cancelActiveDiffLoad,
		createDiffLoadCancellation,
		clearDiffLoadCancellation,
	};
}

async function applyLoadedDiff(
	path: string,
	loadDiff: () => Promise<string>,
	failureMessage: string,
	{ setDiffMode, setDiffContent, setDiffLoading, setDiffPath }: DiffStateSetters,
) {
	setDiffLoading(true);
	try {
		const diff = await loadDiff();
		setDiffContent(diff);
		setDiffPath(path);
		setDiffMode(true);
	} catch (err) {
		console.warn(failureMessage, err);
	} finally {
		setDiffLoading(false);
	}
}

function loadDiffForPath(
	path: string,
	onLoadDiff: ((path: string) => Promise<string>) | undefined,
	diffState: DiffStateSetters,
): Promise<void> {
	if (!onLoadDiff) return Promise.resolve();
	return applyLoadedDiff(
		path,
		() => onLoadDiff(path),
		"Failed to load diff:",
		diffState,
	);
}

type CommitDiffTargetLoad = CommitDiffTarget & {
	onLoadDiffAtCommit: UseDiffModeParams["onLoadDiffAtCommit"];
};

function loadCommitDiffForPath(
	{ path, commitHash, onLoadDiffAtCommit }: CommitDiffTargetLoad,
	diffState: DiffStateSetters,
): Promise<void> {
	if (!onLoadDiffAtCommit) return Promise.resolve();
	return applyLoadedDiff(
		path,
		() => onLoadDiffAtCommit(path, commitHash),
		"Failed to load commit diff:",
		diffState,
	);
}

function shouldHandlePendingCommitDiffRequest(
	activeTabPath: string | null,
	pendingCommitDiffRequest: CommitDiffRequest | null | undefined,
): pendingCommitDiffRequest is CommitDiffRequest {
	return (
		!!pendingCommitDiffRequest &&
		pendingCommitDiffRequest.path === activeTabPath
	);
}

function hasCommitHash(
	pendingCommitDiffRequest: CommitDiffRequest,
): pendingCommitDiffRequest is CommitDiffRequest & { commitHash: string } {
	return (
		typeof pendingCommitDiffRequest.commitHash === "string" &&
		pendingCommitDiffRequest.commitHash.length > 0
	);
}

function buildGuardedDiffStateSetters(
	cancelledRef: DiffLoadCancellation,
	{
		setDiffMode,
		setDiffContent,
		setDiffLoading,
		setDiffPath,
	}: DiffStateSetters,
): DiffStateSetters {
	return {
		setDiffMode: (value) => {
			if (!cancelledRef.current) setDiffMode(value);
		},
		setDiffContent: (value) => {
			if (!cancelledRef.current) setDiffContent(value);
		},
		setDiffLoading: (value) => {
			if (!cancelledRef.current) setDiffLoading(value);
		},
		setDiffPath: (value) => {
			if (!cancelledRef.current) setDiffPath(value);
		},
	};
}

function closeDiffMode(
	activeTabPath: string | null,
	{
		setDiffMode,
		setDiffContent,
		setDiffLoading,
		setDiffPath,
	}: DiffStateSetters,
) {
	setDiffPath(activeTabPath);
	setDiffMode(false);
	setDiffContent(null);
	setDiffLoading(false);
}

interface PendingCommitDiffRun {
	pendingCommitDiffRequest: CommitDiffRequest;
	onLoadDiff: UseDiffModeParams["onLoadDiff"];
	onLoadDiffAtCommit: UseDiffModeParams["onLoadDiffAtCommit"];
	onPendingCommitDiffHandled: UseDiffModeParams["onPendingCommitDiffHandled"];
	diffState: DiffStateSetters;
}

function runPendingCommitDiffRequest({
	pendingCommitDiffRequest,
	onLoadDiff,
	onLoadDiffAtCommit,
	onPendingCommitDiffHandled,
	diffState,
}: PendingCommitDiffRun) {
	const cancelledRef = { current: false };

	const loadDiffPromise = hasCommitHash(pendingCommitDiffRequest)
		? loadCommitDiffForPath(
				{
					path: pendingCommitDiffRequest.path,
					commitHash: pendingCommitDiffRequest.commitHash,
					onLoadDiffAtCommit,
				},
				buildGuardedDiffStateSetters(cancelledRef, diffState),
			)
		: loadDiffForPath(
				pendingCommitDiffRequest.path,
				onLoadDiff,
				buildGuardedDiffStateSetters(cancelledRef, diffState),
			);

	void loadDiffPromise.finally(() => {
		if (cancelledRef.current) return;
		onPendingCommitDiffHandled?.(pendingCommitDiffRequest.requestId);
	});

	return () => {
		cancelledRef.current = true;
	};
}

function usePendingCommitDiffRequest(
	options: UseDiffModeParams & DiffStateSetters,
) {
	const {
		activeTabPath,
		onLoadDiff,
		onLoadDiffAtCommit,
		pendingCommitDiffRequest,
		onPendingCommitDiffHandled,
		setDiffMode,
		setDiffContent,
		setDiffLoading,
		setDiffPath,
	} = options;
	useEffect(() => {
		if (
			!shouldHandlePendingCommitDiffRequest(
				activeTabPath,
				pendingCommitDiffRequest,
			)
		)
			return;
		if (hasCommitHash(pendingCommitDiffRequest) && !onLoadDiffAtCommit) {
			onPendingCommitDiffHandled?.(pendingCommitDiffRequest.requestId);
			return;
		}
		if (!hasCommitHash(pendingCommitDiffRequest) && !onLoadDiff) {
			onPendingCommitDiffHandled?.(pendingCommitDiffRequest.requestId);
			return;
		}

		return runPendingCommitDiffRequest({
			pendingCommitDiffRequest,
			onLoadDiff,
			onLoadDiffAtCommit,
			onPendingCommitDiffHandled,
			diffState: { setDiffMode, setDiffContent, setDiffLoading, setDiffPath },
		});
	}, [
		activeTabPath,
		onLoadDiff,
		onLoadDiffAtCommit,
		onPendingCommitDiffHandled,
		pendingCommitDiffRequest,
		setDiffContent,
		setDiffLoading,
		setDiffMode,
		setDiffPath,
	]);
}

function useDiffPathReset(
	activeTabPath: string | null,
	cancelActiveDiffLoad: () => void,
	diffState: DiffStateSetters,
) {
	useEffect(() => {
		cancelActiveDiffLoad();
		closeDiffMode(activeTabPath, diffState);
	}, [activeTabPath, cancelActiveDiffLoad, diffState]);
}

function useCancelDiffLoadOnUnmount(cancelActiveDiffLoad: () => void) {
	useEffect(() => () => cancelActiveDiffLoad(), [cancelActiveDiffLoad]);
}

function useCommitDiffAction(options: {
	activeTabPath: string | null;
	onLoadDiffAtCommit: UseDiffModeParams["onLoadDiffAtCommit"];
	diffState: DiffStateSetters;
	cancellation: ReturnType<typeof useDiffLoadCancellation>;
}) {
	const { activeTabPath, onLoadDiffAtCommit, diffState, cancellation } =
		options;
	const { createDiffLoadCancellation, clearDiffLoadCancellation } =
		cancellation;
	return useCallback(
		async (commitHash: string, path = activeTabPath) => {
			if (!path) return;
			const loadCancellation = createDiffLoadCancellation();
			try {
				await loadCommitDiffForPath(
					{ path, commitHash, onLoadDiffAtCommit },
					buildGuardedDiffStateSetters(loadCancellation, diffState),
				);
			} finally {
				clearDiffLoadCancellation(loadCancellation);
			}
		},
		[
			activeTabPath,
			clearDiffLoadCancellation,
			createDiffLoadCancellation,
			diffState,
			onLoadDiffAtCommit,
		],
	);
}

function useDiffActions(options: {
	activeTabPath: string | null;
	onLoadDiff: UseDiffModeParams["onLoadDiff"];
	onLoadDiffAtCommit: UseDiffModeParams["onLoadDiffAtCommit"];
	diffState: DiffStateSetters;
	isDiffVisible: boolean;
	cancellation: ReturnType<typeof useDiffLoadCancellation>;
}) {
	const {
		activeTabPath,
		onLoadDiff,
		onLoadDiffAtCommit,
		diffState,
		isDiffVisible,
		cancellation,
	} = options;
	const {
		cancelActiveDiffLoad,
		createDiffLoadCancellation,
		clearDiffLoadCancellation,
	} = cancellation;
	const handleToggleDiff = useCallback(async () => {
		if (isDiffVisible) {
			cancelActiveDiffLoad();
			closeDiffMode(activeTabPath, diffState);
			return;
		}
		if (!activeTabPath || !onLoadDiff) return;
		const loadCancellation = createDiffLoadCancellation();
		try {
			await loadDiffForPath(
				activeTabPath,
				onLoadDiff,
				buildGuardedDiffStateSetters(loadCancellation, diffState),
			);
		} finally {
			clearDiffLoadCancellation(loadCancellation);
		}
	}, [
		activeTabPath,
		cancelActiveDiffLoad,
		clearDiffLoadCancellation,
		createDiffLoadCancellation,
		diffState,
		isDiffVisible,
		onLoadDiff,
	]);
	const handleViewCommitDiff = useCommitDiffAction({
		activeTabPath,
		onLoadDiffAtCommit,
		diffState,
		cancellation,
	});
	return { handleToggleDiff, handleViewCommitDiff };
}

export function useDiffMode({
	activeTabPath,
	onLoadDiff,
	onLoadDiffAtCommit,
	pendingCommitDiffRequest,
	onPendingCommitDiffHandled,
}: UseDiffModeParams) {
	const [diffMode, setDiffMode] = useState(false);
	const [diffContent, setDiffContent] = useState<string | null>(null);
	const [diffLoading, setDiffLoading] = useState(false);
	const [diffPath, setDiffPath] = useState<string | null>(activeTabPath);
	const diffState = useMemo(
		() => ({
			setDiffMode,
			setDiffContent,
			setDiffLoading,
			setDiffPath,
		}),
		[],
	);
	const cancellation = useDiffLoadCancellation();
	const { cancelActiveDiffLoad } = cancellation;

	useDiffPathReset(activeTabPath, cancelActiveDiffLoad, diffState);
	useCancelDiffLoadOnUnmount(cancelActiveDiffLoad);

	usePendingCommitDiffRequest({
		activeTabPath,
		onLoadDiff,
		onLoadDiffAtCommit,
		pendingCommitDiffRequest,
		onPendingCommitDiffHandled,
		setDiffMode,
		setDiffContent,
		setDiffLoading,
		setDiffPath,
	});

	const isDiffVisible = diffMode && diffPath === activeTabPath;
	const { handleToggleDiff, handleViewCommitDiff } = useDiffActions({
		activeTabPath,
		onLoadDiff,
		onLoadDiffAtCommit,
		diffState,
		isDiffVisible,
		cancellation,
	});

	return {
		diffMode: isDiffVisible,
		diffContent: isDiffVisible ? diffContent : null,
		diffLoading,
		handleToggleDiff,
		handleViewCommitDiff,
	};
}

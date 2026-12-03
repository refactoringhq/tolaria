import type { GitProgressEvent } from "isomorphic-git";

export type GitCloneFailurePhase =
	| "repository"
	| "pack-download"
	| "pack-index"
	| "checkout-write";
export type GitCloneFailureCode =
	| "cloneRepositoryFailed"
	| "clonePackDownloadFailed"
	| "clonePackIndexFailed"
	| "cloneCheckoutWriteFailed";
export type GitCloneFailureDetails = {
	phase: GitCloneFailurePhase;
	code: GitCloneFailureCode;
};

const codeByPhase: Record<GitCloneFailurePhase, GitCloneFailureCode> = {
	repository: "cloneRepositoryFailed",
	"pack-download": "clonePackDownloadFailed",
	"pack-index": "clonePackIndexFailed",
	"checkout-write": "cloneCheckoutWriteFailed",
};

export function mapCloneProgress(progress: GitProgressEvent) {
	if (compressionFinished(progress)) {
		return {
			phase: "pack-download" as const,
			progress: { phase: "Receiving objects", loaded: 0, total: 0 },
		};
	}
	if (receivingObjects(progress))
		return { phase: "pack-download" as const, progress };
	if (resolvingDeltas(progress))
		return { phase: "pack-index" as const, progress };
	if (writingCheckout(progress))
		return { phase: "checkout-write" as const, progress };
	return { progress };
}

export function makeGitCloneFailure(
	phase: GitCloneFailurePhase,
	cause: unknown,
): Error & GitCloneFailureDetails {
	const failure = new Error(codeByPhase[phase]) as Error &
		GitCloneFailureDetails;
	failure.name = "GitCloneFailure";
	Object.assign(failure, { phase, code: codeByPhase[phase] });
	Object.defineProperty(failure, "cause", { value: cause });
	return failure;
}

export function gitCloneFailureDetails(
	error: unknown,
): GitCloneFailureDetails | null {
	if (!isGitCloneFailure(error)) return null;
	const phase = error.phase;
	if (!isClonePhase(phase)) return null;
	return { phase, code: codeByPhase[phase] };
}

function compressionFinished(progress: GitProgressEvent) {
	return (
		progress.phase === "Compressing objects" &&
		progress.total > 0 &&
		progress.loaded >= progress.total
	);
}

function receivingObjects(progress: GitProgressEvent) {
	return progress.phase === "Receiving objects";
}

function resolvingDeltas(progress: GitProgressEvent) {
	return progress.phase === "Resolving deltas";
}

function writingCheckout(progress: GitProgressEvent) {
	return progress.phase === "Updating workdir";
}

function isGitCloneFailure(
	error: unknown,
): error is Error & { phase: unknown } {
	return error instanceof Error && error.name === "GitCloneFailure";
}

function isClonePhase(phase: unknown): phase is GitCloneFailurePhase {
	return typeof phase === "string" && phase in codeByPhase;
}

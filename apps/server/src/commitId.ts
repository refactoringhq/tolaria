/** A full commit id (SHA-1 or SHA-256): never an option or a revision expression. */
const COMMIT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export function isCommitId(value: unknown): value is string {
	return typeof value === "string" && COMMIT_ID.test(value);
}

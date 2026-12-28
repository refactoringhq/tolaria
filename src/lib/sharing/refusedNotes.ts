import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import { checkVaultAccess } from "./vaultAccess";

/** The server knows this note no longer, or no longer gives it to this person. */
export function isRefusedNote(reason: unknown): boolean {
	return (
		reason instanceof RemoteError &&
		(reason.status === 404 || reason.status === 403)
	);
}

/**
 * The same question about a note. When it is refused, what the person was given has changed since:
 * that is asked again, for the note may only have another name now (TOL-658).
 */
export function followingRefusals<Question extends unknown[], Answer>(
	ask: (...question: Question) => Promise<Answer>,
): (...question: Question) => Promise<Answer> {
	return (...question) =>
		ask(...question).catch((reason: unknown) => {
			if (isRefusedNote(reason)) void checkVaultAccess();
			throw reason;
		});
}

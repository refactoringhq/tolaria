import { afterEach, describe, expect, it } from "vitest";
import { RemoteError } from "../../packages/collab-client/src/remoteHttp";
import { isMissingNoteError } from "./missingNotes";
import { resetVaultAccessForTests } from "./sharing/vaultAccess";

const notFound = new RemoteError(404, "the server answered 404 for the note");

describe("isMissingNoteError (TOL-671)", () => {
	afterEach(() => {
		window.history.replaceState(null, "", "/");
		resetVaultAccessForTests();
	});

	it.each([
		["the desktop", new Error("File does not exist: /vault/gone.md")],
		["a command that answers with text", "ENOENT: no such file or directory"],
		["the web's server", notFound],
	])("believes %s", (_who, error) => {
		expect(isMissingNoteError(error)).toBe(true);
	});

	it.each([
		["a refusal", new RemoteError(403, "the server answered 403")],
		["a server that is down", new RemoteError(502, "the server answered 502")],
		["a lost network", new TypeError("Failed to fetch")],
	])("takes %s for no answer about the note", (_what, error) => {
		expect(isMissingNoteError(error)).toBe(false);
	});

	it("doubts it for a single shared note, which may have a new name (TOL-658)", () => {
		window.history.replaceState(null, "", "/vaults/v_1/?note=ada.md");
		const grants = [{ scope: "ada.md", role: "viewer" as const }];
		const access = { subject: "u_iris", grants };
		resetVaultAccessForTests({ kind: "shared", access });
		expect(isMissingNoteError(notFound)).toBe(false);
	});
});

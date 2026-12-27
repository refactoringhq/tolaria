import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCESS_VAULT_SCOPE } from "../../packages/protocol/src/index";
import {
	answerSharedNotes,
	leaveSharedNotes,
	openAsGuest,
	openAsVisitor,
} from "../components/shared-notes/sharedNotes.testUtils";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import { useAiFeatures } from "./useAiFeatures";

function aiFeatures(enabled: boolean | null): boolean {
	return renderHook(() => useAiFeatures({ ai_features_enabled: enabled }))
		.result.current;
}

describe("useAiFeatures", () => {
	afterEach(async () => {
		await leaveSharedNotes();
		vi.unstubAllGlobals();
	});

	it("follows the setting in one's own vault", () => {
		expect(aiFeatures(null)).toBe(true);
		expect(aiFeatures(false)).toBe(false);
	});

	it("follows the setting in a whole vault someone shares", () => {
		openAsGuest("editor");
		resetVaultAccessForTests({
			kind: "shared",
			access: {
				subject: "u_iris",
				grants: [{ scope: ACCESS_VAULT_SCOPE, role: "editor" }],
			},
		});
		answerSharedNotes();
		expect(aiFeatures(true)).toBe(true);
		expect(aiFeatures(false)).toBe(false);
	});

	it("is off for guests, who got single notes", () => {
		openAsGuest("editor");
		answerSharedNotes();
		expect(aiFeatures(true)).toBe(false);
	});

	it("is off for visitors with a public link", () => {
		openAsVisitor("editor");
		answerSharedNotes();
		expect(aiFeatures(true)).toBe(false);
	});
});

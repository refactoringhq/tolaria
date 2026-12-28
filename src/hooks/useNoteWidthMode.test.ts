import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccessGrant } from "../../packages/protocol/src/index";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import type { VaultEntry } from "../types";
import { useNoteWidthMode } from "./useNoteWidthMode";

const CONTENT = "---\ntitle: Spring\n---\n\n# Spring\n";

vi.mock("../lib/vaultBackend", () => ({
	createVaultBackend: () => ({
		files: { read: async () => ({ content: CONTENT }) },
	}),
}));

const NOTE = { path: "spring.md", noteWidth: null } as VaultEntry;

function openNote() {
	const updateFrontmatter = vi.fn().mockResolvedValue(undefined);
	const { result } = renderHook(() =>
		useNoteWidthMode({
			tabs: [{ entry: NOTE, content: CONTENT }],
			activeTabPath: NOTE.path,
			vaultPath: "/vault",
			settings: {} as Parameters<typeof useNoteWidthMode>[0]["settings"],
			saveSettings: vi.fn(),
			updateFrontmatter,
			setToastMessage: vi.fn(),
		}),
	);
	return { result, updateFrontmatter };
}

function got(...grants: AccessGrant[]) {
	resetVaultAccessForTests({
		kind: "shared",
		access: { subject: "u_iris", grants },
	});
}

describe("useNoteWidthMode", () => {
	afterEach(() => resetVaultAccessForTests());

	it("keeps the width with the note in one's own vault", async () => {
		const { result, updateFrontmatter } = openNote();

		await act(() => result.current.setNoteWidth("wide"));

		expect(updateFrontmatter).toHaveBeenCalledWith(
			"spring.md",
			"_width",
			"wide",
			{ silent: true },
		);
		expect(result.current.noteWidth).toBe("wide");
	});

	it.each(["viewer", "editor"] as const)(
		"writes nothing into a note shared with a %s",
		async (role) => {
			got({ scope: "spring.md", role });
			const { result, updateFrontmatter } = openNote();

			await act(() => result.current.setNoteWidth("wide"));

			expect(result.current.noteWidth).toBe("wide");
			expect(updateFrontmatter).not.toHaveBeenCalled();
		},
	);

	it("keeps the width with the note for members who may change the vault", async () => {
		got({ scope: "*", role: "editor" });
		const { result, updateFrontmatter } = openNote();

		await act(() => result.current.setNoteWidth("wide"));

		expect(updateFrontmatter).toHaveBeenCalledOnce();
	});
});

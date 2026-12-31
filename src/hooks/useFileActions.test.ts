import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	type TranslationKey,
	type TranslationValues,
	translate,
} from "../lib/i18n";
import { openLocalFile } from "../utils/url";
import { fileActionErrorMessage, useFileActions } from "./useFileActions";

function localizedErrorPayload(
	key: TranslationKey,
	values: TranslationValues,
): string {
	return `tolaria:i18n-error:${JSON.stringify({ key, values })}`;
}

describe("file action error messages", () => {
	it("localizes native reveal error payloads before formatting the toast", () => {
		const path = "/tmp/missing-note.md";
		const detail = translate("it-IT", "fileActions.error.pathMissing", {
			path,
		});
		const error = new Error(
			localizedErrorPayload("fileActions.error.pathMissing", { path }),
		);

		expect(
			fileActionErrorMessage("it-IT", "fileActions.error.revealPath", error),
		).toBe(translate("it-IT", "fileActions.error.revealPath", { detail }));
	});

	it("keeps plain command errors as the translated toast detail", () => {
		expect(
			fileActionErrorMessage(
				"en",
				"fileActions.error.copyPath",
				"clipboard denied",
			),
		).toBe("Failed to copy path: clipboard denied");
	});
});

vi.mock("../utils/url", () => ({ openLocalFile: vi.fn() }));

function renderFileActions(vaultPaths: string[], localVaults = true) {
	const setToastMessage = vi.fn();
	const { result } = renderHook(() =>
		useFileActions({
			localVaults,
			locale: "en",
			selection: { kind: "filter", filter: "all" },
			setToastMessage,
			vaultPath: "/primary",
			vaultPaths,
		}),
	);
	return { actions: result.current, setToastMessage };
}

describe("what can be done with a vault's files", () => {
	it("is everything on the computer they are on", () => {
		expect(Object.keys(renderFileActions(["/primary"]).actions).sort()).toEqual(
			[
				"copyFilePath",
				"copySelectedFolderPath",
				"folderActions",
				"openExternalFile",
				"revealFile",
				"revealSelectedFolder",
			],
		);
	});

	it("is nothing in a browser, where they aren't on this computer", () => {
		expect(renderFileActions(["/primary"], false).actions).toEqual({});
	});
});

describe("Open in default app", () => {
	it.each([
		[["/primary", "/secondary"], "/secondary"],
		[["/primary", "/primary/nested"], "/primary/nested"],
		[["/primary", "/secondary"], "/primary"],
		[["/primary"], "/primary"],
	] as const)("opens files in %j with their owning root %s", (roots, owner) => {
		const path = `${owner}/attachments/sample.pdf`;
		vi.mocked(openLocalFile).mockResolvedValueOnce(undefined);
		renderFileActions([...roots]).actions.openExternalFile?.(path);
		expect(openLocalFile).toHaveBeenLastCalledWith(path, owner);
	});

	it.each([
		["/secondary-other/sample.pdf", "/primary", "outside vault"],
		["/secondary/sample.pdf", "/secondary", "opener failed"],
	])("shows the native failure for %s", async (path, root, error) => {
		vi.mocked(openLocalFile).mockRejectedValueOnce(error);
		const { actions, setToastMessage } = renderFileActions([
			"/primary",
			"/secondary",
		]);
		actions.openExternalFile?.(path);
		expect(openLocalFile).toHaveBeenLastCalledWith(path, root);
		await waitFor(() =>
			expect(setToastMessage).toHaveBeenCalledWith(
				`Failed to open file: ${error}`,
			),
		);
	});
});

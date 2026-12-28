import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultEntry } from "../types";
import { baseEntry } from "./BreadcrumbBar.testUtils";
import {
	type UseEditorDocumentExportParams,
	useEditorDocumentExport,
} from "./useEditorDocumentExport";

const analytics = vi.hoisted(() => ({
	trackNoteDocumentExported: vi.fn(),
	trackNoteDocumentExportFailed: vi.fn(),
}));

vi.mock("../lib/productAnalytics", () => analytics);

const entry: VaultEntry = {
	...baseEntry,
	path: "/vault/reference.md",
	filename: "reference.md",
	fileKind: "markdown",
};
const savedMarkdown =
	"# Reference\n\nA paragraph.\n\n![Diagram](attachments/diagram.png)\n";

function params(
	overrides: Partial<UseEditorDocumentExportParams> = {},
): UseEditorDocumentExportParams {
	return {
		activeTab: { entry, content: savedMarkdown },
		available: true,
		invokeExport: vi
			.fn()
			.mockResolvedValue("/home/me/Downloads/reference.docx"),
		onToast: vi.fn(),
		rawMode: false,
		vaultPath: "/vault",
		waitForRender: () => Promise.resolve(),
		...overrides,
	};
}

async function runExport(
	options: UseEditorDocumentExportParams,
	format: "docx" | "textbundle" = "docx",
) {
	const { result } = renderHook(() => useEditorDocumentExport(options));
	await act(async () => {
		result.current?.(format);
		await Promise.resolve();
		await Promise.resolve();
	});
}

describe("useEditorDocumentExport", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("exports the note markdown unchanged and tells the user where it went", async () => {
		const options = params();

		await runExport(options);

		expect(options.invokeExport).toHaveBeenCalledWith({
			defaultFilename: "reference.md",
			format: "docx",
			markdown: savedMarkdown,
			notePath: "/vault/reference.md",
			vaultPath: "/vault",
		});
		expect(options.onToast).toHaveBeenCalledWith(
			"Exported reference.docx to Downloads",
		);
		expect(options.activeTab?.content).toBe(savedMarkdown);
	});

	it("flushes pending edits and exports the raw editor text in raw mode", async () => {
		const flushPendingEditorChange = vi.fn().mockReturnValue(true);
		const waitForRender = vi.fn().mockResolvedValue(undefined);
		const options = params({
			flushPendingEditorChange,
			rawLatestContentRef: { current: "# Edited in raw\n" },
			rawMode: true,
			waitForRender,
		});

		await runExport(options, "textbundle");

		expect(flushPendingEditorChange).toHaveBeenCalledOnce();
		expect(waitForRender).toHaveBeenCalledOnce();
		expect(options.invokeExport).toHaveBeenCalledWith(
			expect.objectContaining({
				format: "textbundle",
				markdown: "# Edited in raw\n",
			}),
		);
	});

	it("stays quiet when the user cancels the save dialog", async () => {
		const options = params({ invokeExport: vi.fn().mockResolvedValue(null) });

		await runExport(options);

		expect(options.onToast).not.toHaveBeenCalled();
	});

	it("shows the error when the export fails", async () => {
		const options = params({
			invokeExport: vi.fn().mockRejectedValue(new Error("disk full")),
		});

		await runExport(options);

		expect(options.onToast).toHaveBeenCalledWith(
			"Could not export the note: disk full",
		);
	});

	it("refuses files that are not Markdown notes", async () => {
		const options = params({
			activeTab: { entry: { ...entry, fileKind: "binary" }, content: "" },
		});

		await runExport(options);

		expect(options.invokeExport).not.toHaveBeenCalled();
		expect(options.onToast).toHaveBeenCalledWith(
			"Open a Markdown note before exporting it.",
		);
		expect(analytics.trackNoteDocumentExportFailed).toHaveBeenCalledWith(
			"docx",
			"export_unavailable",
		);
	});

	it("offers no export outside the desktop app", () => {
		const { result } = renderHook(() =>
			useEditorDocumentExport(params({ available: false })),
		);

		expect(result.current).toBeUndefined();
	});
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	exportedLocation,
	exportNoteDocument,
	type NoteDocumentExportRequest,
} from "./noteDocumentExport";

const analytics = vi.hoisted(() => ({
	trackNoteDocumentExported: vi.fn(),
	trackNoteDocumentExportFailed: vi.fn(),
}));

vi.mock("../lib/productAnalytics", () => analytics);

const request: NoteDocumentExportRequest = {
	defaultFilename: "reference.md",
	format: "docx",
	markdown: "# Reference\n",
	notePath: "/vault/reference.md",
	vaultPath: "/vault",
};

describe("exportNoteDocument", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("sends the note to the native exporter and reports the written file", async () => {
		const invokeExport = vi.fn().mockResolvedValue("/exports/reference.docx");

		await expect(exportNoteDocument(request, invokeExport)).resolves.toBe(
			"/exports/reference.docx",
		);

		expect(invokeExport).toHaveBeenCalledWith(request);
		expect(analytics.trackNoteDocumentExported).toHaveBeenCalledWith("docx");
	});

	it("treats a cancelled save dialog as no export", async () => {
		const invokeExport = vi.fn().mockResolvedValue(null);

		await expect(
			exportNoteDocument({ ...request, format: "textbundle" }, invokeExport),
		).resolves.toBeNull();

		expect(analytics.trackNoteDocumentExported).not.toHaveBeenCalled();
		expect(analytics.trackNoteDocumentExportFailed).not.toHaveBeenCalled();
	});

	it("reports a failed export and passes the error on", async () => {
		const invokeExport = vi.fn().mockRejectedValue(new Error("disk full"));

		await expect(exportNoteDocument(request, invokeExport)).rejects.toThrow(
			"disk full",
		);

		expect(analytics.trackNoteDocumentExportFailed).toHaveBeenCalledWith(
			"docx",
			"export_error",
		);
	});
});

describe("exportedLocation", () => {
	it("names the file and its folder for POSIX and Windows paths", () => {
		expect(exportedLocation("/home/me/Downloads/reference.docx")).toEqual({
			file: "reference.docx",
			folder: "Downloads",
		});
		expect(exportedLocation("C:\\Export Test\\reference.textbundle\\")).toEqual(
			{ file: "reference.textbundle", folder: "Export Test" },
		);
	});

	it("falls back to the path when there is no folder", () => {
		expect(exportedLocation("reference.docx")).toEqual({
			file: "reference.docx",
			folder: "reference.docx",
		});
	});
});

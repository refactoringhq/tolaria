import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPdfDocument } from "./pdfPreviewRuntime";

const { getDocumentMock, pdfWorkers } = vi.hoisted(() => ({
	getDocumentMock: vi.fn(),
	pdfWorkers: [] as { destroy: () => void; port: unknown }[],
}));

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
	PDFWorker: {
		create: ({ port }: { port: unknown }) => {
			const worker = { destroy: vi.fn(), port };
			pdfWorkers.push(worker);
			return worker;
		},
	},
	getDocument: getDocumentMock,
}));

class FakeWorker {
	static started: FakeWorker[] = [];
	terminate = vi.fn();
	constructor(
		readonly url: URL,
		readonly options: WorkerOptions,
	) {
		FakeWorker.started.push(this);
	}
}

const loadingTaskDestroy = vi.fn();

function mockLoadingTask(promise: Promise<unknown>) {
	getDocumentMock.mockReturnValue({ destroy: loadingTaskDestroy, promise });
}

describe("loadPdfDocument", () => {
	beforeEach(() => {
		getDocumentMock.mockReset();
		loadingTaskDestroy.mockReset();
		pdfWorkers.length = 0;
		FakeWorker.started = [];
		vi.stubGlobal("Worker", FakeWorker);
		mockLoadingTask(Promise.resolve({ getPage: vi.fn(), numPages: 3 }));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		"asset://localhost/vault/report.pdf",
		"http://asset.localhost/vault/report.pdf",
		"https://asset.localhost/vault/report.pdf",
		`blob:${window.location.origin}/123`,
	])("loads %s", async (source) => {
		const document = await loadPdfDocument(source);
		expect(getDocumentMock).toHaveBeenCalledWith({
			url: source,
			worker: pdfWorkers[0],
		});
		expect(document.numPages).toBe(3);
	});

	it("renders through the legacy build in an app worker with polyfills (macOS 13 WebKit)", async () => {
		const nativeWithResolvers = Promise.withResolvers;
		delete (Promise as { withResolvers?: unknown }).withResolvers;
		try {
			await loadPdfDocument("asset://localhost/vault/report.pdf");
			expect(typeof Promise.withResolvers).toBe("function");
			expect(Promise.withResolvers).not.toBe(nativeWithResolvers);
		} finally {
			Promise.withResolvers = nativeWithResolvers;
		}
		const [port] = FakeWorker.started;
		expect(port.url.pathname).toMatch(/pdfPreview\.worker\.ts$/);
		expect(port.options).toEqual({ type: "module" });
		expect(pdfWorkers[0].port).toBe(port);
	});

	it("stops the worker when the document is destroyed", async () => {
		const document = await loadPdfDocument("asset://localhost/report.pdf");
		await document.destroy();
		expect(loadingTaskDestroy).toHaveBeenCalled();
		expect(pdfWorkers[0].destroy).toHaveBeenCalled();
		expect(FakeWorker.started[0].terminate).toHaveBeenCalled();
	});

	it("stops the worker when a PDF fails to load", async () => {
		mockLoadingTask(Promise.reject(new Error("Invalid PDF structure")));
		await expect(
			loadPdfDocument("asset://localhost/broken.pdf"),
		).rejects.toThrow("Invalid PDF structure");
		expect(loadingTaskDestroy).toHaveBeenCalled();
		expect(FakeWorker.started[0].terminate).toHaveBeenCalled();
	});

	it.each([
		"file:///etc/report.pdf",
		"javascript:alert(1)",
		"https://example.com/report.pdf",
		"http://evil.localhost/report.pdf",
		"data:application/pdf;base64,JVBERi0xLjQK",
		"blob:https://example.com/123",
		"/vault/report.pdf",
		"http://[",
		"asset://evil.example/report.pdf",
		"asset:report.pdf",
		"asset://user@localhost/report.pdf",
		"asset://localhost:8080/report.pdf",
		"http://user@asset.localhost/report.pdf",
	])("rejects %s without fetching it", async (source) => {
		await expect(loadPdfDocument(source)).rejects.toThrow(
			"Unsupported PDF source",
		);
		expect(getDocumentMock).not.toHaveBeenCalled();
		expect(FakeWorker.started).toHaveLength(0);
	});
});

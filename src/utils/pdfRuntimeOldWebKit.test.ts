import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { installPdfRuntimePolyfills } from "./pdfRuntimePolyfills";

// APIs PDF.js 6 calls that macOS 13 WebKit (Safari 16.6) does not ship.
const OLD_WEBKIT_GAPS: [object, PropertyKey][] = [
	[Promise, "withResolvers"],
	[URL, "parse"],
	[Map.prototype, "getOrInsertComputed"],
	[ArrayBuffer.prototype, "transferToFixedLength"],
	[ReadableStream.prototype, Symbol.asyncIterator],
	[Response.prototype, "bytes"],
	[Blob.prototype, "bytes"],
	[AbortSignal, "any"],
];
const removedApis: [object, PropertyKey, PropertyDescriptor][] = [];

function removeOldWebKitGaps() {
	for (const [target, name] of OLD_WEBKIT_GAPS) {
		const descriptor = Object.getOwnPropertyDescriptor(target, name);
		if (!descriptor) continue;
		removedApis.push([target, name, descriptor]);
		Reflect.deleteProperty(target, name);
	}
}

function restoreRemovedApis() {
	for (const [target, name, descriptor] of removedApis) {
		Object.defineProperty(target, name, descriptor);
	}
}

function onePageTextPdf(text: string): Uint8Array {
	const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
	];
	let pdf = "%PDF-1.3\n";
	const offsets = objects.map((body, index) => {
		const offset = pdf.length;
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
		return offset;
	});
	const xrefOffset = pdf.length;
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) {
		pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
	}
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
	return new TextEncoder().encode(pdf);
}

describe("PDF.js on a macOS 13 WebKit runtime", () => {
	beforeAll(() => {
		removeOldWebKitGaps();
		installPdfRuntimePolyfills();
	});

	afterAll(restoreRemovedApis);

	it("opens a valid one-page PDF and reads its text", async () => {
		expect(removedApis.length).toBeGreaterThan(0);
		const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
		Object.assign(globalThis, {
			pdfjsWorker: await import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
		});
		const loadingTask = pdfjs.getDocument({
			data: onePageTextPdf("Tolaria preview"),
			verbosity: pdfjs.VerbosityLevel.ERRORS,
		});
		try {
			const document = await loadingTask.promise;
			const page = await document.getPage(1);
			const operators = await page.getOperatorList();
			const text = await page.getTextContent();

			expect(document.numPages).toBe(1);
			expect(operators.fnArray.length).toBeGreaterThan(0);
			expect(text.items.map((item) => ("str" in item ? item.str : ""))).toContain(
				"Tolaria preview",
			);
		} finally {
			await loadingTask.destroy();
		}
	});
});

import { describe, expect, it } from "vitest";
import { installPdfRuntimePolyfills } from "./pdfRuntimePolyfills";

// A scope shaped like macOS 13 WebKit: the globals exist, the newer methods don't.
function oldWebKitScope() {
	const oldGlobal = () => ({ prototype: {} });
	return {
		AbortSignal: oldGlobal(),
		ArrayBuffer: oldGlobal(),
		Blob: oldGlobal(),
		Promise: function OldPromise() {},
		ReadableStream: oldGlobal(),
		Response: oldGlobal(),
	} as unknown as typeof globalThis;
}

function polyfilledScope() {
	const scope = oldWebKitScope();
	installPdfRuntimePolyfills(scope);
	return scope as unknown as Record<string, Record<PropertyKey, unknown>>;
}

describe("installPdfRuntimePolyfills", () => {
	it("adds Promise.withResolvers", async () => {
		const scope = polyfilledScope();
		const withResolvers = scope.Promise
			.withResolvers as () => PromiseWithResolvers<string>;
		const resolved = withResolvers();
		resolved.resolve("page");
		await expect(resolved.promise).resolves.toBe("page");
		const rejected = withResolvers();
		rejected.reject(new Error("broken"));
		await expect(rejected.promise).rejects.toThrow("broken");
	});

	it("adds ArrayBuffer.prototype.transferToFixedLength", () => {
		const prototype = polyfilledScope().ArrayBuffer.prototype;
		const transfer = prototype.transferToFixedLength as (
			this: ArrayBuffer,
			length?: number,
		) => ArrayBuffer;
		const source = new Uint8Array([1, 2, 3, 4]).buffer;
		expect([...new Uint8Array(transfer.call(source, 2))]).toEqual([1, 2]);
		expect([...new Uint8Array(transfer.call(source, 6))]).toEqual([
			1, 2, 3, 4, 0, 0,
		]);
		expect(transfer.call(source).byteLength).toBe(4);
	});

	it("makes ReadableStream async-iterable and releases the reader", async () => {
		const prototype = polyfilledScope().ReadableStream.prototype;
		const values = prototype[Symbol.asyncIterator] as (
			this: ReadableStream<number>,
		) => AsyncIterable<number>;
		const stream = new ReadableStream<number>({
			start(controller) {
				controller.enqueue(1);
				controller.enqueue(2);
				controller.close();
			},
		});
		const chunks: number[] = [];
		for await (const chunk of values.call(stream)) chunks.push(chunk);
		expect(chunks).toEqual([1, 2]);
		expect(stream.locked).toBe(false);
	});

	it("releases the reader when a stream read fails or the loop stops early", async () => {
		const prototype = polyfilledScope().ReadableStream.prototype;
		const values = prototype[Symbol.asyncIterator] as (
			this: ReadableStream<number>,
		) => AsyncIterable<number>;
		const failing = new ReadableStream<number>({
			pull(controller) {
				controller.error(new Error("broken stream"));
			},
		});
		await expect(async () => {
			for await (const chunk of values.call(failing)) expect(chunk).toBeUndefined();
		}).rejects.toThrow("broken stream");
		expect(failing.locked).toBe(false);

		const endless = new ReadableStream<number>({
			pull(controller) {
				controller.enqueue(1);
			},
		});
		for await (const chunk of values.call(endless)) {
			expect(chunk).toBe(1);
			break;
		}
		expect(endless.locked).toBe(false);
	});

	it("adds Response.prototype.bytes and Blob.prototype.bytes", async () => {
		const scope = polyfilledScope();
		const responseBytes = scope.Response.prototype.bytes as (
			this: Response,
		) => Promise<Uint8Array>;
		const blobBytes = scope.Blob.prototype.bytes as (
			this: Blob,
		) => Promise<Uint8Array>;
		const blob = {
			arrayBuffer: async () => new Uint8Array([7, 8]).buffer,
		} as Blob;
		expect([...(await blobBytes.call(blob))]).toEqual([7, 8]);
		expect([...(await responseBytes.call(new Response("%PDF")))]).toEqual([
			37, 80, 68, 70,
		]);
	});

	it("adds AbortSignal.any", () => {
		const any = polyfilledScope().AbortSignal.any as (
			signals: AbortSignal[],
		) => AbortSignal;
		const first = new AbortController();
		const second = new AbortController();
		const combined = any([first.signal, second.signal]);
		expect(combined.aborted).toBe(false);
		second.abort("closed");
		expect(combined.aborted).toBe(true);
		expect(combined.reason).toBe("closed");
		expect(any([AbortSignal.abort("done")]).reason).toBe("done");
	});

	it("keeps native implementations", () => {
		const nativeWithResolvers = Promise.withResolvers;
		installPdfRuntimePolyfills();
		expect(Promise.withResolvers).toBe(nativeWithResolvers);
	});

	it("skips globals the scope does not have", () => {
		expect(() =>
			installPdfRuntimePolyfills({
				Promise: function OldPromise() {},
			} as unknown as typeof globalThis),
		).not.toThrow();
	});
});

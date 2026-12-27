import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { diffRgbaImages } from "../engine/pixelDiff.ts";
import { decodePng, encodePng, type RgbaImage } from "../engine/pngCodec.ts";

function buildCustomPng(options: {
	width: number;
	height: number;
	colorType: number;
	rows: Array<{ filter: number; bytes: number[] }>;
}): Buffer {
	const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(options.width, 0);
	ihdr.writeUInt32BE(options.height, 4);
	ihdr[8] = 8;
	ihdr[9] = options.colorType;
	const raw = Buffer.concat(
		options.rows.map((row) => Buffer.from([row.filter, ...row.bytes])),
	);
	const idat = deflateSync(raw);
	const makeChunk = (type: string, payload: Buffer) => {
		const len = Buffer.alloc(4);
		len.writeUInt32BE(payload.length, 0);
		return Buffer.concat([
			len,
			Buffer.from(type, "ascii"),
			payload,
			Buffer.alloc(4),
		]);
	};
	return Buffer.concat([
		sig,
		makeChunk("IHDR", ihdr),
		makeChunk("IDAT", idat),
		makeChunk("IEND", Buffer.alloc(0)),
	]);
}

function makeSolidImage(
	width: number,
	height: number,
	rgba: [number, number, number, number],
): RgbaImage {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i += 1) {
		data[i * 4] = rgba[0];
		data[i * 4 + 1] = rgba[1];
		data[i * 4 + 2] = rgba[2];
		data[i * 4 + 3] = rgba[3];
	}
	return { width, height, data };
}

describe("PNG codec and perceptual pixel diff engine", () => {
	it("round-trips RGBA PNG buffers identically", () => {
		const img = makeSolidImage(12, 8, [21, 93, 255, 255]);
		img.data[0] = 250;
		img.data[1] = 249;
		img.data[2] = 247;
		const encoded = encodePng(img);
		const decoded = decodePng(encoded);

		expect(decoded.width).toBe(12);
		expect(decoded.height).toBe(8);
		expect(Array.from(decoded.data)).toEqual(Array.from(img.data));
	});

	it("rejects invalid PNG signatures", () => {
		expect(() => decodePng(Buffer.from("not-a-png"))).toThrow(/valid PNG/u);
	});

	it("reports zero diff for identical images", () => {
		const a = makeSolidImage(16, 16, [255, 255, 255, 255]);
		const b = makeSolidImage(16, 16, [255, 255, 255, 255]);
		const result = diffRgbaImages(a, b);
		expect(result.diffPixels).toBe(0);
		expect(result.diffRatio).toBe(0);
		expect(result.dimensionsChanged).toBe(false);
		expect(result.changedRegions).toEqual([]);
	});

	it("detects changed pixels, changed regions, and dimension changes", () => {
		const baseline = makeSolidImage(16, 16, [255, 255, 255, 255]);
		const current = makeSolidImage(20, 16, [255, 255, 255, 255]);
		current.data[0] = 21;
		current.data[1] = 93;
		current.data[2] = 255;

		const result = diffRgbaImages(baseline, current);
		expect(result.dimensionsChanged).toBe(true);
		expect(result.diffPixels).toBe(1 + 4 * 16);
		expect(result.diffRatio).toBeGreaterThan(0.2);
		expect(result.changedRegions.length).toBeGreaterThan(0);

		const encodedDiff = encodePng(result.diffImage);
		const decodedDiff = decodePng(encodedDiff);
		expect(decodedDiff.width).toBe(20);
		expect(decodedDiff.height).toBe(16);
	});

	it("decodes RGB, grayscale, gray+alpha, and all PNG scanline filters (Sub/Up/Avg/Paeth)", () => {
		const rgb = decodePng(
			buildCustomPng({
				width: 2,
				height: 4,
				colorType: 2,
				rows: [
					{ filter: 1, bytes: [10, 20, 30, 5, 5, 5] },
					{ filter: 2, bytes: [1, 1, 1, 1, 1, 1] },
					{ filter: 3, bytes: [2, 2, 2, 2, 2, 2] },
					{ filter: 4, bytes: [3, 3, 3, 3, 3, 3] },
				],
			}),
		);
		expect(rgb.width).toBe(2);
		expect(rgb.data[0]).toBe(10);
		expect(rgb.data[3]).toBe(255);

		const gray = decodePng(
			buildCustomPng({
				width: 1,
				height: 1,
				colorType: 0,
				rows: [{ filter: 0, bytes: [128] }],
			}),
		);
		expect(Array.from(gray.data)).toEqual([128, 128, 128, 255]);

		const grayAlpha = decodePng(
			buildCustomPng({
				width: 1,
				height: 1,
				colorType: 4,
				rows: [{ filter: 0, bytes: [200, 90] }],
			}),
		);
		expect(Array.from(grayAlpha.data)).toEqual([200, 200, 200, 90]);

		expect(() =>
			decodePng(
				buildCustomPng({
					width: 16_384,
					height: 16_384,
					colorType: 6,
					rows: [{ filter: 0, bytes: [0] }],
				}),
			),
		).toThrow(/pixel count/u);

		expect(() =>
			decodePng(
				buildCustomPng({
					width: 4,
					height: 4,
					colorType: 6,
					rows: [{ filter: 0, bytes: [0, 0] }],
				}),
			),
		).toThrow(/truncated/u);
	});
});

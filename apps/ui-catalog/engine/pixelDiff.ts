import type { ChangedRegion } from "../scenarios/schema.ts";
import type { RgbaImage } from "./pngCodec.ts";

export interface PixelDiffOptions {
	threshold?: number;
}

export interface PixelDiffResult {
	diffPixels: number;
	totalPixels: number;
	diffRatio: number;
	dimensionsChanged: boolean;
	changedRegions: ChangedRegion[];
	diffImage: RgbaImage;
}

interface Point {
	x: number;
	y: number;
}

type RgbTriplet = [number, number, number];

const MAX_YIQ_DELTA = 35215;
const GRID_CELL_SIZE = 64;

function blendChannel(value: number, alpha: number): number {
	return 255 + ((value - 255) * alpha) / 255;
}

function isWithinImage(img: RgbaImage, pt: Point): boolean {
	return pt.x < img.width && pt.y < img.height;
}

function readBlendedPixel(img: RgbaImage, pt: Point): RgbTriplet {
	if (!isWithinImage(img, pt)) return [255, 255, 255];
	const idx = (pt.y * img.width + pt.x) * 4;
	const alpha = img.data[idx + 3] ?? 255;
	const r = img.data[idx] ?? 0;
	const g = img.data[idx + 1] ?? 0;
	const b = img.data[idx + 2] ?? 0;
	if (alpha === 255) return [r, g, b];
	return [
		blendChannel(r, alpha),
		blendChannel(g, alpha),
		blendChannel(b, alpha),
	];
}

function sameRgb(a: RgbTriplet, b: RgbTriplet): boolean {
	return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** Perceptual YIQ squared color distance (Kotsarenko & Ramos). */
function colorDelta(
	baseline: RgbaImage,
	current: RgbaImage,
	pt: Point,
): number {
	const first = readBlendedPixel(baseline, pt);
	const second = readBlendedPixel(current, pt);
	if (sameRgb(first, second)) return 0;
	const dr = first[0] - second[0];
	const dg = first[1] - second[1];
	const db = first[2] - second[2];
	const dy = dr * 0.29889531 + dg * 0.58662247 + db * 0.11448223;
	const di = dr * 0.59597799 - dg * 0.2741761 - db * 0.32180189;
	const dq = dr * 0.21147017 - dg * 0.52261711 + db * 0.31114694;
	return 0.5053 * dy * dy + 0.299 * di * di + 0.1957 * dq * dq;
}

function writeDimmedBasePixel(
	out: Uint8Array,
	offset: number,
	rgb: RgbTriplet,
): void {
	const gray = Math.round(rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114);
	const lifted = Math.round(gray * 0.28 + 255 * 0.72);
	out[offset] = lifted;
	out[offset + 1] = lifted;
	out[offset + 2] = lifted;
	out[offset + 3] = 255;
}

function writeHighlightPixel(
	out: Uint8Array,
	offset: number,
	outOfBounds: boolean,
): void {
	out[offset] = outOfBounds ? 214 : 229;
	out[offset + 1] = outOfBounds ? 158 : 62;
	out[offset + 2] = outOfBounds ? 46 : 62;
	out[offset + 3] = 255;
}

function collectChangedRegions(
	cells: Set<string>,
	width: number,
	height: number,
): ChangedRegion[] {
	const regions: ChangedRegion[] = [];
	for (const key of cells) {
		const [gxText, gyText] = key.split(",");
		const x = Number(gxText) * GRID_CELL_SIZE;
		const y = Number(gyText) * GRID_CELL_SIZE;
		regions.push({
			x,
			y,
			width: Math.min(GRID_CELL_SIZE, width - x),
			height: Math.min(GRID_CELL_SIZE, height - y),
		});
	}
	return regions.slice(0, 24);
}

export function diffRgbaImages(
	baseline: RgbaImage,
	current: RgbaImage,
	options: PixelDiffOptions = {},
): PixelDiffResult {
	const threshold = options.threshold ?? 0.1;
	const maxDelta = MAX_YIQ_DELTA * threshold * threshold;
	const width = Math.max(baseline.width, current.width);
	const height = Math.max(baseline.height, current.height);
	const dimensionsChanged =
		baseline.width !== current.width || baseline.height !== current.height;
	const out = new Uint8Array(width * height * 4);
	const dirtyCells = new Set<string>();
	let diffPixels = 0;

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const pt: Point = { x, y };
			const offset = (y * width + x) * 4;
			const outside =
				!isWithinImage(baseline, pt) || !isWithinImage(current, pt);
			if (outside || colorDelta(baseline, current, pt) > maxDelta) {
				diffPixels += 1;
				writeHighlightPixel(out, offset, outside);
				dirtyCells.add(
					`${Math.floor(x / GRID_CELL_SIZE)},${Math.floor(y / GRID_CELL_SIZE)}`,
				);
			} else {
				writeDimmedBasePixel(out, offset, readBlendedPixel(current, pt));
			}
		}
	}

	const totalPixels = Math.max(1, width * height);
	return {
		diffPixels,
		totalPixels,
		diffRatio: diffPixels / totalPixels,
		dimensionsChanged,
		changedRegions: collectChangedRegions(dirtyCells, width, height),
		diffImage: { width, height, data: out },
	};
}

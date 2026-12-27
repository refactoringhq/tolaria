import { deflateSync, inflateSync } from "node:zlib";

export interface RgbaImage {
	width: number;
	height: number;
	data: Uint8Array;
}

interface PngHeader {
	width: number;
	height: number;
	bitDepth: number;
	colorType: number;
	interlace: number;
}

interface FilterSample {
	filterType: number;
	raw: number;
	left: number;
	up: number;
	upLeft: number;
}

interface ScanlineTask {
	rawRow: Uint8Array;
	prevRow: Uint8Array | null;
	outRow: Uint8Array;
	filterType: number;
	bpp: number;
}

interface RowExpandTask {
	row: Uint8Array;
	colorType: number;
	out: Uint8Array;
	outOffset: number;
	width: number;
}

interface PngChunk {
	type: string;
	data: Buffer;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const COLOR_TYPE_CHANNELS = new Map<number, number>([
	[0, 1],
	[2, 3],
	[4, 2],
	[6, 4],
]);

const CRC_TABLE = buildCrcTable();

function buildCrcTable(): Uint32Array {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n += 1) {
		let value = n;
		for (let bit = 0; bit < 8; bit += 1) {
			value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		}
		table[n] = value >>> 0;
	}
	return table;
}

function crc32(buffer: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of buffer) {
		crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function channelsForHeader(header: Pick<PngHeader, "colorType">): number {
	const channels = COLOR_TYPE_CHANNELS.get(header.colorType);
	if (channels === undefined) {
		throw new Error(`Unsupported PNG color type: ${header.colorType}`);
	}
	return channels;
}

function paethPredictor(
	sample: Pick<FilterSample, "left" | "up" | "upLeft">,
): number {
	const { left, up, upLeft } = sample;
	const estimate = left + up - upLeft;
	const distLeft = Math.abs(estimate - left);
	const distUp = Math.abs(estimate - up);
	const distUpLeft = Math.abs(estimate - upLeft);
	if (distLeft <= distUp && distLeft <= distUpLeft) return left;
	return distUp <= distUpLeft ? up : upLeft;
}

function unfilterByte(sample: FilterSample): number {
	const { filterType, raw, left, up } = sample;
	if (filterType === 0) return raw;
	if (filterType === 1) return (raw + left) & 0xff;
	if (filterType === 2) return (raw + up) & 0xff;
	if (filterType === 3) return (raw + ((left + up) >> 1)) & 0xff;
	if (filterType === 4) return (raw + paethPredictor(sample)) & 0xff;
	throw new Error(`Unsupported PNG filter type: ${filterType}`);
}

function unfilterScanline(task: ScanlineTask): void {
	const { rawRow, prevRow, outRow, filterType, bpp } = task;
	for (let idx = 0; idx < rawRow.length; idx += 1) {
		const left = idx >= bpp ? (outRow[idx - bpp] ?? 0) : 0;
		const up = prevRow ? (prevRow[idx] ?? 0) : 0;
		const upLeft = prevRow && idx >= bpp ? (prevRow[idx - bpp] ?? 0) : 0;
		outRow[idx] = unfilterByte({
			filterType,
			raw: rawRow[idx] ?? 0,
			left,
			up,
			upLeft,
		});
	}
}

function writeRgbPixel(task: RowExpandTask, src: number, dst: number): void {
	task.out[dst] = task.row[src] ?? 0;
	task.out[dst + 1] = task.row[src + 1] ?? 0;
	task.out[dst + 2] = task.row[src + 2] ?? 0;
	task.out[dst + 3] = 255;
}

function writeGrayPixel(task: RowExpandTask, src: number, dst: number): void {
	const gray = task.row[src] ?? 0;
	task.out[dst] = gray;
	task.out[dst + 1] = gray;
	task.out[dst + 2] = gray;
	task.out[dst + 3] = task.colorType === 4 ? (task.row[src + 1] ?? 255) : 255;
}

function expandRowToRgba(task: RowExpandTask): void {
	if (task.colorType === 6) {
		task.out.set(task.row, task.outOffset);
		return;
	}
	const bpp = channelsForHeader({ colorType: task.colorType });
	for (let x = 0; x < task.width; x += 1) {
		const src = x * bpp;
		const dst = task.outOffset + x * 4;
		if (task.colorType === 2) writeRgbPixel(task, src, dst);
		else writeGrayPixel(task, src, dst);
	}
}

const MAX_PNG_DIMENSION = 16_384;
const MAX_PNG_PIXELS = 16_000_000;
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;

function isSupportedDimension(size: number): boolean {
	return size > 0 && size <= MAX_PNG_DIMENSION;
}

function assertSupportedDimensions(header: PngHeader): void {
	if (
		!isSupportedDimension(header.width) ||
		!isSupportedDimension(header.height)
	) {
		throw new Error(
			`Unsupported PNG dimensions: ${header.width}x${header.height}`,
		);
	}
	if (header.width * header.height > MAX_PNG_PIXELS) {
		throw new Error(
			`PNG pixel count exceeds safety limit: ${header.width}x${header.height}`,
		);
	}
}

function assertSupportedHeader(header: PngHeader): void {
	assertSupportedDimensions(header);
	if (header.bitDepth !== 8) {
		throw new Error(`Unsupported PNG bit depth: ${header.bitDepth}`);
	}
	if (header.interlace !== 0) {
		throw new Error("Interlaced PNG images are not supported");
	}
}

function parseHeader(data: Buffer): PngHeader {
	if (data.length < 13) {
		throw new Error("PNG IHDR chunk is truncated");
	}
	const header: PngHeader = {
		width: data.readUInt32BE(0),
		height: data.readUInt32BE(4),
		bitDepth: data[8] ?? 0,
		colorType: data[9] ?? 0,
		interlace: data[12] ?? 0,
	};
	assertSupportedHeader(header);
	return header;
}

function collectChunks(buffer: Buffer): PngChunk[] {
	if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
		throw new Error("Input is not a valid PNG file");
	}
	const chunks: PngChunk[] = [];
	let offset = 8;
	while (offset + 12 <= buffer.length) {
		const length = buffer.readUInt32BE(offset);
		const type = buffer.toString("ascii", offset + 4, offset + 8);
		const dataStart = offset + 8;
		const dataEnd = dataStart + length;
		if (dataEnd + 4 > buffer.length) break;
		chunks.push({ type, data: buffer.subarray(dataStart, dataEnd) });
		offset = dataEnd + 4;
		if (type === "IEND") break;
	}
	return chunks;
}

function extractImageData(buffer: Buffer): { header: PngHeader; idat: Buffer } {
	const chunks = collectChunks(buffer);
	const ihdrChunk = chunks.find((chunk) => chunk.type === "IHDR");
	if (!ihdrChunk) throw new Error("PNG is missing IHDR chunk");
	const idatParts = chunks
		.filter((chunk) => chunk.type === "IDAT")
		.map((chunk) => chunk.data);
	return {
		header: parseHeader(ihdrChunk.data),
		idat: Buffer.concat(idatParts),
	};
}

function inflateScanlines(
	idat: Buffer,
	header: PngHeader,
	stride: number,
): Buffer {
	const expectedInflated = header.height * (stride + 1);
	if (expectedInflated > MAX_INFLATED_BYTES) {
		throw new Error("PNG image exceeds maximum decoded size");
	}
	const inflated = inflateSync(idat, { maxOutputLength: MAX_INFLATED_BYTES });
	if (inflated.length < expectedInflated) {
		throw new Error("PNG IDAT stream is truncated");
	}
	return inflated;
}

export function decodePng(buffer: Buffer): RgbaImage {
	const { header, idat } = extractImageData(buffer);
	const bpp = channelsForHeader(header);
	const stride = header.width * bpp;
	const inflated = inflateScanlines(idat, header, stride);
	const rgba = new Uint8Array(header.width * header.height * 4);
	let prevRow: Uint8Array | null = null;

	for (let y = 0; y < header.height; y += 1) {
		const rowOffset = y * (stride + 1);
		const filterType = inflated[rowOffset] ?? 0;
		const rawRow = inflated.subarray(rowOffset + 1, rowOffset + 1 + stride);
		const outRow = new Uint8Array(stride);
		unfilterScanline({ rawRow, prevRow, outRow, filterType, bpp });
		expandRowToRgba({
			row: outRow,
			colorType: header.colorType,
			out: rgba,
			outOffset: y * header.width * 4,
			width: header.width,
		});
		prevRow = outRow;
	}
	return { width: header.width, height: header.height, data: rgba };
}

function buildChunk(chunk: PngChunk): Buffer {
	const typeBuf = Buffer.from(chunk.type, "ascii");
	const lenBuf = Buffer.alloc(4);
	lenBuf.writeUInt32BE(chunk.data.length, 0);
	const body = Buffer.concat([typeBuf, chunk.data]);
	const crcBuf = Buffer.alloc(4);
	crcBuf.writeUInt32BE(crc32(body), 0);
	return Buffer.concat([lenBuf, body, crcBuf]);
}

export function encodePng(image: RgbaImage): Buffer {
	const { width, height, data } = image;
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = 6;
	const rowBytes = width * 4;
	const raw = Buffer.alloc(height * (rowBytes + 1));
	for (let y = 0; y < height; y += 1) {
		const dst = y * (rowBytes + 1);
		raw[dst] = 0;
		raw.set(data.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
	}
	const compressed = deflateSync(raw, { level: 6 });
	return Buffer.concat([
		PNG_SIGNATURE,
		buildChunk({ type: "IHDR", data: ihdr }),
		buildChunk({ type: "IDAT", data: compressed }),
		buildChunk({ type: "IEND", data: Buffer.alloc(0) }),
	]);
}

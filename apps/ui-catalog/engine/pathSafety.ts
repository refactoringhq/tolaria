import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

export {
	assertValidPlatform,
	assertValidTheme,
	assertValidViewport,
} from "../scenarios/schema.ts";

export function assertWithinRoot(rootDir: string, targetPath: string): string {
	const resolvedRoot = resolve(rootDir);
	const resolvedTarget = resolve(resolvedRoot, targetPath);
	const rel = relative(resolvedRoot, resolvedTarget);
	if (rel.startsWith("..") || isAbsolute(rel)) {
		throw new Error(
			`Refusing to access path outside allowed root: ${targetPath}`,
		);
	}
	return resolvedTarget;
}

export function sha256Buffer(buffer: Buffer): string {
	return createHash("sha256").update(buffer).digest("hex");
}

export async function readJsonFile<T>(
	rootDir: string,
	relativePath: string,
): Promise<T | null> {
	const safePath = assertWithinRoot(rootDir, relativePath);
	try {
		const content = await readFile(safePath, "utf8");
		return JSON.parse(content) as T;
	} catch {
		return null;
	}
}

export async function writeJsonFile(
	rootDir: string,
	relativePath: string,
	value: unknown,
): Promise<void> {
	const safePath = assertWithinRoot(rootDir, relativePath);
	await mkdir(dirname(safePath), { recursive: true });
	await writeFile(safePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function writeBinaryFile(
	rootDir: string,
	relativePath: string,
	bytes: Buffer,
): Promise<void> {
	const safePath = assertWithinRoot(rootDir, relativePath);
	await mkdir(dirname(safePath), { recursive: true });
	await writeFile(safePath, bytes);
}

export function sanitizeSlug(raw: string): string {
	const cleaned = raw
		.replace(/[^a-zA-Z0-9_-]+/gu, "-")
		.replace(/^-+|-+$/gu, "");
	return cleaned.length > 0 ? cleaned : "item";
}

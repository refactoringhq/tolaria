import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
	CloudDocFragment,
	LiveCloudHtmlPaths,
} from "../scenarios/schema.ts";
import { sanitizeCloudHtml } from "./htmlSanitizer.ts";
import {
	assertWithinRoot,
	readJsonFile,
	sanitizeSlug,
	sha256Buffer,
	writeBinaryFile,
} from "./pathSafety.ts";

export interface IngestedCloudDocs {
	byScreen: Map<string, LiveCloudHtmlPaths>;
	cloudSha?: string;
	webLockSha?: string;
}

export async function ingestCloudDocs(
	catalogRoot: string,
): Promise<IngestedCloudDocs> {
	const fragment = await readJsonFile<CloudDocFragment>(
		catalogRoot,
		"data/cloud-docs/fragment.json",
	);
	const byScreen = new Map<string, LiveCloudHtmlPaths>();
	if (fragment?.schemaVersion !== 2) {
		return { byScreen };
	}

	const docsRoot = assertWithinRoot(catalogRoot, "data/cloud-docs");
	for (const entry of fragment.docs) {
		const rawPath = assertWithinRoot(docsRoot, entry.relativeHtmlPath);
		const rawHtml = await readFile(rawPath, "utf8");
		const slug = sanitizeSlug(entry.screenKey);
		const lightHtml = sanitizeCloudHtml(rawHtml, "light");
		const darkHtml = sanitizeCloudHtml(rawHtml, "dark");
		const lightRel = join("cloud-docs", `${slug}__light.html`);
		const darkRel = join("cloud-docs", `${slug}__dark.html`);
		const lightBuf = Buffer.from(lightHtml, "utf8");
		const darkBuf = Buffer.from(darkHtml, "utf8");

		await writeBinaryFile(
			catalogRoot,
			join("public/catalog-data", lightRel),
			lightBuf,
		);
		await writeBinaryFile(
			catalogRoot,
			join("public/catalog-data", darkRel),
			darkBuf,
		);

		byScreen.set(entry.screenKey, {
			light: `catalog-data/${lightRel}`,
			dark: `catalog-data/${darkRel}`,
			sha256: sha256Buffer(lightBuf),
			generatedAt: entry.generatedAt,
			cloudCommitSha: fragment.cloudCommitSha,
		});
	}

	return {
		byScreen,
		cloudSha: fragment.cloudCommitSha,
		webLockSha: fragment.webLockSha,
	};
}

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { approveBaseline, registerProposal } from "../engine/baselineEngine.ts";
import { mergeCatalog } from "../engine/manifestMerger.ts";
import {
	assertValidPlatform,
	assertValidTheme,
	assertValidViewport,
	assertWithinRoot,
	sanitizeSlug,
	writeBinaryFile,
	writeJsonFile,
} from "../engine/pathSafety.ts";
import { encodePng } from "../engine/pngCodec.ts";
import type { CaptureFragment } from "../scenarios/schema.ts";

const tempDirs: string[] = [];

afterEach(async () => {
	for (const dir of tempDirs.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

function makePng(rgb: [number, number, number]): Buffer {
	const data = new Uint8Array(10 * 10 * 4);
	for (let i = 0; i < 100; i += 1) {
		data[i * 4] = rgb[0];
		data[i * 4 + 1] = rgb[1];
		data[i * 4 + 2] = rgb[2];
		data[i * 4 + 3] = 255;
	}
	return encodePng({ width: 10, height: 10, data });
}

async function seedFragment(
	root: string,
	rgb: [number, number, number],
	sha: string,
): Promise<void> {
	const png = makePng(rgb);
	await writeBinaryFile(
		root,
		"data/fragments/desktop-app/images/default.png",
		png,
	);
	const fragment: CaptureFragment = {
		schemaVersion: 1,
		runner: "desktop-app",
		platform: "desktop",
		source: "desktop-app",
		generatedAt: "2026-12-27T12:00:00.000Z",
		commitSha: sha,
		captures: [
			{
				screenKey: "desktop.workspace.default",
				platform: "desktop",
				viewport: "desktop",
				theme: "light",
				source: "desktop-app",
				relativeImagePath: "images/default.png",
				width: 10,
				height: 10,
				capturedAt: "2026-12-27T12:00:00.000Z",
			},
		],
	};
	await writeJsonFile(
		root,
		"data/fragments/desktop-app/fragment.json",
		fragment,
	);
}

function findDefaultScreen(manifest: Awaited<ReturnType<typeof mergeCatalog>>) {
	const screen = manifest.screens.find(
		(s) => s.scenario.key === "desktop.workspace.default",
	);
	expect(screen).toBeDefined();
	return screen;
}

describe("manifest merger, baseline approval, and proposals", () => {
	it("rejects path traversal, dot slugs, and invalid platform/viewport/theme values", () => {
		expect(() => assertWithinRoot("/tmp/catalog", "../../etc/passwd")).toThrow(
			/outside allowed root/u,
		);
		expect(sanitizeSlug("..")).toBe("item");
		expect(sanitizeSlug("desktop.workspace.default")).toBe(
			"desktop-workspace-default",
		);
		expect(() => assertValidPlatform("../evil")).toThrow(/Invalid catalog/u);
		expect(() => assertValidViewport("../evil")).toThrow(/Invalid catalog/u);
		expect(() => assertValidTheme("../evil")).toThrow(/Invalid catalog/u);
	});

	it("merges fragments, approves baselines, and detects visual changes", async () => {
		const root = await mkdtemp(join(tmpdir(), "tolaria-catalog-test-"));
		tempDirs.push(root);

		await seedFragment(root, [250, 249, 247], "aaa11111");
		const first = findDefaultScreen(
			await mergeCatalog({ catalogRoot: root, tolariaSha: "aaa11111" }),
		);
		expect(first?.changeStatus).toBe("new");
		expect(first?.hasChanges).toBe(true);

		const approved = await approveBaseline({
			catalogRoot: root,
			platform: "desktop",
		});
		expect(approved.approvedVariants).toBe(1);
		expect(findDefaultScreen(approved.manifest)?.changeStatus).toBe(
			"unchanged",
		);

		await seedFragment(root, [21, 93, 255], "bbb22222");
		const changed = findDefaultScreen(
			await mergeCatalog({ catalogRoot: root, tolariaSha: "bbb22222" }),
		);
		expect(changed?.changeStatus).toBe("changed");
		expect(changed?.maxDiffRatio).toBe(1);
		expect(changed?.diffs["desktop:light"]?.diffImagePath).toContain(
			"catalog-data/diffs/desktop/",
		);
	});

	it("attaches design proposals onto catalog screens", async () => {
		const root = await mkdtemp(join(tmpdir(), "tolaria-catalog-proposal-"));
		tempDirs.push(root);
		await seedFragment(root, [250, 249, 247], "aaa11111");
		await mergeCatalog({ catalogRoot: root, tolariaSha: "aaa11111" });

		const proposed = await registerProposal({
			catalogRoot: root,
			screenKey: "desktop.workspace.default",
			viewport: "desktop",
			theme: "light",
			imageBytes: makePng([56, 161, 105]),
			title: "Refined sidebar spacing",
			author: "Luca",
			rationale: "Tighter inset rhythm",
			linearIssue: "TOL-701",
		});
		expect(proposed.proposal.linearIssue).toBe("TOL-701");
		expect(findDefaultScreen(proposed.manifest)?.proposals).toHaveLength(1);
	});
});

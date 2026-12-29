import {
	access,
	cp,
	mkdir,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { SITE_SCENARIO_ROUTES } from "../scenarios/liveMounts.ts";
import { assertWithinRoot } from "./pathSafety.ts";

const SITE_PREFIX = "/catalog-data/site";
const ROOT_ASSET_ATTR_PATTERN =
	/\b(href|src)=(")\/(assets\/|fonts\/|media\/|vp-icons\.css|favicon\.[a-z]+|apple-touch-icon\.png)/gu;
const CSS_ROOT_URL_PATTERN = /url\(\s*(["']?)\/(assets|fonts|media)\//gu;
const GA_SCRIPT_PATTERN =
	/<script[^>]*googletagmanager\.com[^>]*><\/script>\s*(?:<script>[^<]*gtag\([^<]*<\/script>)?/giu;
const INLINE_JS_CLASS_SCRIPT =
	/<script>document\.documentElement\.classList\.add\(["']js["']\)<\/script>\s*/giu;
const MANIFEST_LINK_PATTERN = /<link\s+rel="manifest"[^>]*>\s*/giu;
const ANY_SCRIPT_PATTERN = /<script\b[^>]*>[\s\S]*?<\/script>/giu;
const MODULEPRELOAD_PATTERN = /<link\s+rel="modulepreload"[^>]*>\s*/giu;
const VITEPRESS_META_MARKER = 'name="generator" content="VitePress';
const LANDING_ROUTE_GUARD =
	"location.pathname!==`/`&&location.pathname!==`/index.html`";
const LANDING_ROUTE_REWRITE =
	"!(location.pathname===`/`||location.pathname.endsWith(`/index.html`))";

const SITE_STATIC_ENTRIES = [
	"assets",
	"fonts",
	"media",
	"vp-icons.css",
	"favicon.ico",
	"favicon.svg",
	"apple-touch-icon.png",
] as const;

interface SiteCopyRequest {
	readonly srcRoot: string;
	readonly destRoot: string;
	readonly relPath: string;
}

interface SiteBundleConfig {
	readonly srcRoots: readonly string[];
	readonly destDir: string;
	readonly htmlFiles: readonly string[];
}

async function pathExists(absPath: string): Promise<boolean> {
	try {
		await access(absPath);
		return true;
	} catch {
		return false;
	}
}

async function copyEntryIfExists(req: SiteCopyRequest): Promise<void> {
	const src = join(req.srcRoot, req.relPath);
	if (!(await pathExists(src))) return;
	const dest = join(req.destRoot, req.relPath);
	await mkdir(req.destRoot, { recursive: true });
	await cp(src, dest, { recursive: true, force: true });
}

function addHtmlJsClass(html: string): string {
	return html.replace(/<html\b([^>]*)>/iu, (match, attrs: string) => {
		if (/\bclass=/iu.test(attrs)) return match;
		return `<html${attrs} class="js">`;
	});
}

export function rewriteSiteHtmlForCatalog(html: string): string {
	const withoutManifest = html.replace(MANIFEST_LINK_PATTERN, "");
	const cleaned = withoutManifest.includes(VITEPRESS_META_MARKER)
		? withoutManifest
				.replace(ANY_SCRIPT_PATTERN, "")
				.replace(MODULEPRELOAD_PATTERN, "")
		: addHtmlJsClass(
				withoutManifest
					.replace(GA_SCRIPT_PATTERN, "")
					.replace(INLINE_JS_CLASS_SCRIPT, ""),
			);
	return cleaned.replace(ROOT_ASSET_ATTR_PATTERN, `$1=$2${SITE_PREFIX}/$3`);
}

function rewriteSiteCssForCatalog(css: string): string {
	return css.replace(CSS_ROOT_URL_PATTERN, `url($1${SITE_PREFIX}/$2/`);
}

function rewriteLandingJsForCatalog(js: string): string {
	return js
		.replaceAll("`/media/", `\`${SITE_PREFIX}/media/`)
		.replaceAll('"/media/', `"${SITE_PREFIX}/media/`)
		.replaceAll(LANDING_ROUTE_GUARD, LANDING_ROUTE_REWRITE);
}

async function rewriteAssetsDirectory(destDir: string): Promise<void> {
	const assetsDir = join(destDir, "assets");
	if (!(await pathExists(assetsDir))) return;
	const entries = await readdir(assetsDir);
	for (const name of entries) {
		const abs = join(assetsDir, name);
		if (name.endsWith(".css")) {
			const raw = await readFile(abs, "utf8");
			await writeFile(abs, rewriteSiteCssForCatalog(raw), "utf8");
		} else if (name.startsWith("index-") && name.endsWith(".js")) {
			const raw = await readFile(abs, "utf8");
			await writeFile(abs, rewriteLandingJsForCatalog(raw), "utf8");
		}
	}
}

async function copyStaticSiteBundle(config: SiteBundleConfig): Promise<void> {
	const allPaths = [...SITE_STATIC_ENTRIES, ...config.htmlFiles];
	for (const srcRoot of config.srcRoots) {
		if (!(await pathExists(srcRoot))) continue;
		for (const relPath of allPaths) {
			await copyEntryIfExists({ srcRoot, destRoot: config.destDir, relPath });
		}
	}
}

/**
 * Copies only the registered Tolaria website scenario pages and their static
 * assets into `public/catalog-data/site/`, stripping analytics and inline
 * bootstrap scripts and rewriting root-relative URLs cleanly.
 */
export async function syncBuiltSitePages(
	repoRoot: string,
	catalogRoot: string,
): Promise<Map<string, string>> {
	const destDir = assertWithinRoot(catalogRoot, "public/catalog-data/site");
	const vitepressDist = assertWithinRoot(repoRoot, "site/.vitepress/dist");
	const landingDist = assertWithinRoot(repoRoot, "site/landing/dist");
	const htmlFiles = Object.values(SITE_SCENARIO_ROUTES).map((route) =>
		route.replace(/^catalog-data\/site\//u, ""),
	);

	await rm(destDir, { recursive: true, force: true });
	await copyStaticSiteBundle({
		srcRoots: [vitepressDist, landingDist],
		destDir,
		htmlFiles,
	});
	await rewriteAssetsDirectory(destDir);

	const availableRoutes = new Map<string, string>();
	for (const [screenKey, routePath] of Object.entries(SITE_SCENARIO_ROUTES)) {
		const relUnderPublic = routePath.replace(/^catalog-data\//u, "");
		const fileAbs = assertWithinRoot(
			catalogRoot,
			join("public/catalog-data", relUnderPublic),
		);
		if (await pathExists(fileAbs)) {
			const rawHtml = await readFile(fileAbs, "utf8");
			await writeFile(fileAbs, rewriteSiteHtmlForCatalog(rawHtml), "utf8");
			availableRoutes.set(screenKey, routePath);
		}
	}
	return availableRoutes;
}

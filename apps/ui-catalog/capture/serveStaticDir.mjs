import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const MIME = {
	".css": "text/css; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".ico": "image/x-icon",
	".js": "application/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".png": "image/png",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".woff2": "font/woff2",
};

const port = Number(process.argv[2] ?? "41775");
const roots = process.argv.slice(3).map((dir) => resolve(dir));

function isStrictlyInsideRoot(rootDir, target) {
	return target.startsWith(`${rootDir}${sep}`);
}

async function existingFileInside(rootDir, candidate) {
	if (!isStrictlyInsideRoot(rootDir, candidate)) return null;
	const info = await stat(candidate).catch(() => null);
	return info?.isFile() ? candidate : null;
}

async function resolveInRoot(rootDir, cleaned) {
	const candidate = resolve(rootDir, cleaned || "index.html");
	const direct = await existingFileInside(rootDir, candidate);
	if (direct) return direct;
	const nested = await existingFileInside(
		rootDir,
		join(candidate, "index.html"),
	);
	if (nested) return nested;
	return existingFileInside(rootDir, `${candidate}.html`);
}

async function resolveAcrossRoots(requestPath) {
	const cleaned = requestPath.split("?")[0].replace(/^\/+/u, "");
	for (const rootDir of roots) {
		const hit = await resolveInRoot(rootDir, cleaned);
		if (hit) return hit;
	}
	return null;
}

const server = createServer(async (req, res) => {
	try {
		const filePath = await resolveAcrossRoots(req.url ?? "/");
		if (!filePath) {
			res.writeHead(404);
			res.end("Not Found");
			return;
		}
		const body = await readFile(filePath);
		const mime =
			MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
		res.writeHead(200, { "content-type": mime });
		res.end(body);
	} catch {
		res.writeHead(500);
		res.end("Internal Server Error");
	}
});

server.listen(port, "127.0.0.1", () => {
	process.stdout.write(
		`Serving ${roots.join(", ")} at http://127.0.0.1:${port}\n`,
	);
});

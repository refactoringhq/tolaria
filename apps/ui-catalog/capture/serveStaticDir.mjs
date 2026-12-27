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

function isInsideRoot(rootDir, target) {
	return target === rootDir || target.startsWith(`${rootDir}${sep}`);
}

async function existingFile(path) {
	const info = await stat(path).catch(() => null);
	return info?.isFile() ? path : null;
}

async function resolveInRoot(rootDir, cleaned) {
	const candidate = resolve(rootDir, cleaned || "index.html");
	if (!isInsideRoot(rootDir, candidate)) return null;
	const direct = await existingFile(candidate);
	if (direct) return direct;
	const nested = await existingFile(join(candidate, "index.html"));
	if (nested) return nested;
	return existingFile(`${candidate}.html`);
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
});

server.listen(port, "127.0.0.1", () => {
	process.stdout.write(
		`Serving ${roots.join(", ")} at http://127.0.0.1:${port}\n`,
	);
});

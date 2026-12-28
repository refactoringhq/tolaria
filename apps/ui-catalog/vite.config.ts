import { join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { catalogDevReviewPlugin } from "./engine/devReviewPlugin.ts";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CATALOG_ROOT = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
	root: CATALOG_ROOT,
	base: "./",
	plugins: [react(), tailwindcss(), catalogDevReviewPlugin(CATALOG_ROOT)],
	resolve: {
		alias: {
			"@": join(REPO_ROOT, "src"),
			"@catalog": CATALOG_ROOT,
		},
	},
	server: {
		host: "127.0.0.1",
		port: 5280,
		strictPort: false,
	},
	preview: {
		host: "127.0.0.1",
		port: 4180,
		strictPort: false,
	},
	build: {
		outDir: join(CATALOG_ROOT, "dist"),
		emptyOutDir: true,
		sourcemap: true,
	},
});

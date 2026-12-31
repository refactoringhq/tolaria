import { join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { catalogVitePlugins } from "./vitePlugins.ts";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CATALOG_ROOT = fileURLToPath(new URL(".", import.meta.url));

function catalogManualChunks(id: string): string | undefined {
	if (id.includes("/@phosphor-icons/react/dist/csr/")) {
		return "phosphor-icons";
	}
	return undefined;
}

export default defineConfig({
	root: CATALOG_ROOT,
	base: "./",
	plugins: [...catalogVitePlugins(), react(), tailwindcss()],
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
		sourcemap: false,
		rollupOptions: {
			input: {
				index: join(CATALOG_ROOT, "index.html"),
				sandbox: join(CATALOG_ROOT, "sandbox.html"),
			},
			output: {
				manualChunks: catalogManualChunks,
			},
		},
	},
});

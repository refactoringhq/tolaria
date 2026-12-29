import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { catalogVitePlugins } from "./vitePlugins.ts";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CATALOG_ROOT = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
	root: CATALOG_ROOT,
	plugins: [...catalogVitePlugins(), react()],
	resolve: {
		alias: {
			"@": join(REPO_ROOT, "src"),
			"@catalog": CATALOG_ROOT,
		},
	},
	test: {
		globals: true,
		environment: "jsdom",
		setupFiles: [join(REPO_ROOT, "src/test/setup.ts")],
		execArgv: ["--no-experimental-webstorage"],
		include: ["test/**/*.test.{ts,tsx}"],
		coverage: {
			provider: "v8",
			reporter: ["text-summary", "json-summary"],
			reportsDirectory: join(tmpdir(), "tolaria-ui-catalog-coverage"),
			include: ["scenarios/**/*.ts", "engine/**/*.ts", "src/**/*.{ts,tsx}"],
			exclude: ["src/main.tsx", "src/sandbox/main.tsx", "engine/cli.ts"],
			thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
		},
	},
});

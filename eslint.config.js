import js from "@eslint/js";
import * as eslintConfig from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default eslintConfig.defineConfig([
	eslintConfig.globalIgnores([
		"dist",
		"apps/web/dist",
		"apps/ui-catalog/dist",
		"apps/ui-catalog/data",
		"apps/ui-catalog/public/catalog-data",
		"coverage",
		"site/.vitepress/cache/",
		"site/.vitepress/dist/",
		"site/landing/",
		"src-tauri/resources/mcp-server/",
		"src-tauri/target/",
		"src-tauri/gen/",
		"tools/",
		"videos/",
		".verity/",
	]),
	{
		files: ["**/*.{ts,tsx}"],
		extends: [
			js.configs.recommended,
			tseslint.configs.recommended,
			reactHooks.configs.flat.recommended,
			reactRefresh.configs.vite,
		],
		languageOptions: {
			ecmaVersion: 2020,
			globals: globals.browser,
		},
		rules: {
			"react-hooks/refs": "error",
			"react-hooks/set-state-in-effect": "error",
		},
	},
	{
		// Code that runs in the WebKit of a user's Mac. The bug behind this rule only shows on ARM processors.
		// Our tests run on x86, so an ordinary test passes with and without the flag.
		files: ["{src,packages,apps/web}/**/*.{ts,tsx}"],
		rules: {
			"no-restricted-syntax": [
				"error",
				{
					selector:
						':matches(CallExpression[callee.property.name="split"], VariableDeclarator) > Literal[regex.flags=/[uv]/][regex.pattern=/\\\\[rn]/][regex.pattern=/^(\\\\[rn]|[()?:|+*{},\\d\\[\\]])+$/]',
					message:
						"Split lines without the `u` flag, as in /\\r?\\n/. With it, WebKit on some Apple Silicon Macs skips characters after an emoji, misses line breaks and glues lines together (TOL-1).",
				},
			],
		},
	},
]);

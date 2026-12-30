import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const workingDirectory = process.cwd();
const { buildEditorBundle } = await import("./build-wysiwyg-editor-html.mjs");
const result = await buildEditorBundle();
const editorBundle = result.outputFiles.find((file) =>
	file.path.endsWith(".js"),
)?.text;
const generatedHtml = readFileSync(
	new URL(
		"../src/components/workspace/MobileWysiwygTentapEditorHtml.ts",
		import.meta.url,
	),
	"utf8",
);

test("editor bundle uses installed TenTap source instead of its opaque dependency bundle", () => {
	const inputs = Object.keys(result.metafile.inputs);
	assert.ok(
		inputs.some((input) => input.endsWith("/src/webEditorUtils/useTenTap.tsx")),
	);
	assert.ok(
		inputs.some((input) => input.includes("/@tiptap/core/dist/index.js")),
	);
	assert.equal(
		inputs.some((input) => /tentap-editor\/lib-web\/index\./.test(input)),
		false,
	);
	assert.equal(
		inputs.some((input) => /react-native\/index\./.test(input)),
		false,
	);
	assert.equal(
		inputs.filter((input) =>
			/\/@tiptap\/core\/dist\/index\.(?:cjs|js)$/.test(input),
		).length,
		1,
	);
	assert.equal(
		inputs.filter((input) =>
			/\/prosemirror-state\/dist\/index\.(?:cjs|js)$/.test(input),
		).length,
		1,
	);
	assert.ok(editorBundle?.includes("ReactNativeWebView"));
	assert.equal(process.cwd(), workingDirectory);
});

test("generated editor page has the horizontal rule of its source", () => {
	assert.ok(editorBundle?.includes('name:"horizontalRule"'));
	const horizontalRuleInputRule = String.raw`find:/^(?:---|—-|___\s|\*\*\*\s)$/`;
	assert.ok(editorBundle?.includes(horizontalRuleInputRule));
	assert.ok(
		generatedHtml.includes(
			JSON.stringify(horizontalRuleInputRule).slice(1, -1),
		),
	);
});

test("editor page splits lines without the `u` flag, which some iPhones and iPads get wrong after an emoji", () => {
	const unicodeLineSplit = /\.split\(\/[^/]*\\[rn][^/]*\/[a-z]*[uv]/;
	assert.equal(editorBundle?.match(unicodeLineSplit)?.[0], undefined);
	assert.equal(generatedHtml.match(unicodeLineSplit)?.[0], undefined);
});

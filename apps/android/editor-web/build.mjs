import { build } from 'esbuild'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const entryPoint = path.join(__dirname, 'src/editor.ts')
const outHtml = path.resolve(__dirname, '../app/src/main/assets/wysiwyg-editor.html')

const result = await build({
  absWorkingDir: __dirname,
  bundle: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  entryPoints: [entryPoint],
  format: 'iife',
  minify: true,
  outfile: 'editor.js',
  platform: 'browser',
  target: ['chrome89'],
  write: false,
})

const bundle = result.outputFiles.find((f) => f.path.endsWith('.js'))?.text
if (!bundle) throw new Error('Failed to produce WYSIWYG editor JS bundle')

const safeBundle = bundle.replace(/<\/script/gi, '<\\/script')

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<title>Tolaria WYSIWYG Editor</title>
<style>
  @font-face { font-family: "Inter"; src: url("https://tolaria.local/fonts/inter-regular.ttf") format("truetype"); font-weight: 400; font-style: normal; }
  @font-face { font-family: "Inter"; src: url("https://tolaria.local/fonts/inter-medium.ttf") format("truetype"); font-weight: 500; font-style: normal; }
  @font-face { font-family: "Inter"; src: url("https://tolaria.local/fonts/inter-semibold.ttf") format("truetype"); font-weight: 600; font-style: normal; }
  @font-face { font-family: "Inter"; src: url("https://tolaria.local/fonts/inter-bold.ttf") format("truetype"); font-weight: 700; font-style: normal; }
  @font-face { font-family: "Inter Tight"; src: url("https://tolaria.local/fonts/inter-tight-semibold.ttf") format("truetype"); font-weight: 600; font-style: normal; }
  @font-face { font-family: "Inter Tight"; src: url("https://tolaria.local/fonts/inter-tight-bold.ttf") format("truetype"); font-weight: 700; font-style: normal; }

  :root {
    --bg: #ffffff;
    --text: #19191b;
    --heading: #19191b;
    --muted: #585960;
    --faint: #6b6c74;
    --primary: #155dff;
    --primary-soft: #f0f5ff;
    --border: #e8e8e6;
    --well: #efefee;
    --code-bg: #efefee;
    --code-fg: #e1002c;
    --mark-bg: #fcecc5;
    --mark-fg: #19191b;
    --find-bg: rgba(250, 204, 21, 0.36);
    --find-active-bg: rgba(21, 93, 255, 0.28);
    --heading-family: "Inter Tight", Inter, system-ui, sans-serif;
    --font-family: Inter, Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    --mono-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    --font-size: 17px;
    --line-height: 1.58;
    --max-width: 730px;
  }

  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    min-height: 100%;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-family);
    font-size: var(--font-size);
    line-height: var(--line-height);
    -webkit-font-smoothing: antialiased;
    overflow-x: hidden;
  }

  #editor {
    width: 100%;
    min-height: 100vh;
  }

  .ProseMirror {
    margin: 0 auto;
    max-width: var(--max-width);
    min-height: calc(100vh - 24px);
    padding: 8px 20px 140px;
    outline: none;
    caret-color: var(--primary);
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .ProseMirror p.is-editor-empty:first-child::before {
    content: attr(data-placeholder);
    float: left;
    color: var(--faint);
    pointer-events: none;
    height: 0;
  }

  .ProseMirror h1 {
    font-family: var(--heading-family);
    font-size: clamp(29px, 1.94em, 39px);
    font-weight: 700;
    line-height: 1.16;
    letter-spacing: normal;
    color: var(--heading);
    margin: 4px 0 14px;
  }

  .ProseMirror h2 {
    font-family: var(--heading-family);
    font-size: 1.26em;
    font-weight: 600;
    line-height: 1.28;
    letter-spacing: normal;
    color: var(--heading);
    margin: 24px 0 8px;
  }

  .ProseMirror h3 {
    font-size: 1.12em;
    font-weight: 600;
    line-height: 1.35;
    color: var(--heading);
    margin: 18px 0 6px;
  }

  .ProseMirror h4, .ProseMirror h5, .ProseMirror h6 {
    font-size: 1.0em;
    font-weight: 600;
    color: var(--heading);
    margin: 14px 0 4px;
  }

  .ProseMirror p {
    margin: 0 0 11px;
  }

  .ProseMirror strong { font-weight: 650; color: var(--heading); }
  .ProseMirror em { font-style: italic; }
  .ProseMirror s { color: var(--muted); text-decoration: line-through; }

  .ProseMirror mark {
    background: var(--mark-bg);
    color: var(--mark-fg);
    border-radius: 4px;
    padding: 1px 4px;
  }

  .ProseMirror code {
    font-family: var(--mono-family);
    font-size: 0.87em;
    background: var(--code-bg);
    color: var(--code-fg);
    border-radius: 5px;
    padding: 1.5px 5px;
  }

  .ProseMirror pre {
    background: var(--well);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px 14px;
    margin: 12px 0;
    overflow-x: auto;
    font-family: var(--mono-family);
    font-size: 0.86em;
    line-height: 1.5;
  }

  .ProseMirror pre code {
    background: transparent;
    color: var(--text);
    padding: 0;
    font-size: inherit;
  }

  .ProseMirror blockquote {
    border-left: 3.5px solid var(--primary);
    background: color-mix(in srgb, var(--well) 60%, transparent);
    border-radius: 0 10px 10px 0;
    margin: 12px 0;
    padding: 10px 14px;
    color: var(--muted);
    font-style: italic;
  }

  .ProseMirror blockquote p:last-child { margin-bottom: 0; }

  .ProseMirror ul, .ProseMirror ol {
    margin: 0 0 12px;
    padding-left: 24px;
  }

  .ProseMirror li { margin: 4px 0; }
  .ProseMirror li p { margin: 0 0 4px; }

  .ProseMirror ul[data-type="taskList"] {
    list-style: none;
    padding-left: 2px;
  }

  .ProseMirror ul[data-type="taskList"] li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin: 6px 0;
  }

  .ProseMirror ul[data-type="taskList"] li > label {
    flex: 0 0 auto;
    margin-top: 3px;
    user-select: none;
    display: flex;
    align-items: center;
  }

  .ProseMirror ul[data-type="taskList"] li > label input[type="checkbox"] {
    appearance: none;
    -webkit-appearance: none;
    width: 21px;
    height: 21px;
    border-radius: 7px;
    border: 1.6px solid #a6a6aa;
    background: transparent;
    cursor: pointer;
    position: relative;
    transition: background-color 160ms ease, border-color 160ms ease, transform 240ms cubic-bezier(0.22, 1.42, 0.4, 1);
  }

  .ProseMirror ul[data-type="taskList"] li > label input[type="checkbox"]:checked {
    background: var(--primary);
    border-color: var(--primary);
    transform: scale(1.04);
  }

  .ProseMirror ul[data-type="taskList"] li > label input[type="checkbox"]:checked::after {
    content: "";
    position: absolute;
    left: 6px;
    top: 2px;
    width: 5px;
    height: 10px;
    border: solid #ffffff;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }

  .ProseMirror ul[data-type="taskList"] li > div {
    flex: 1 1 auto;
    min-width: 0;
  }

  .ProseMirror ul[data-type="taskList"] li[data-checked="true"] > div {
    color: var(--faint);
    text-decoration: line-through;
  }

  .ProseMirror hr {
    border: 0;
    border-top: 1px solid var(--border);
    margin: 20px 0;
  }

  .ProseMirror a {
    color: var(--primary);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--primary) 43%, transparent);
    text-underline-offset: 2.5px;
    font-weight: 400;
    cursor: pointer;
  }

  .ProseMirror a[href^="tolaria://wikilink/"] {
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--primary) 43%, transparent);
    text-underline-offset: 2.5px;
    background: transparent;
    padding: 0;
  }

  .ProseMirror img {
    display: block;
    max-width: 100%;
    height: auto;
    border-radius: 14px;
    margin: 12px 0;
    border: 1px solid var(--border);
  }

  .ProseMirror .tableWrapper {
    max-width: 100%;
    overflow-x: auto;
    margin: 14px 0;
    border-radius: 12px;
    border: 1px solid var(--border);
  }

  .ProseMirror table {
    border-collapse: collapse;
    width: 100%;
    font-size: 0.92em;
    table-layout: auto;
  }

  .ProseMirror th, .ProseMirror td {
    border: 1px solid var(--border);
    padding: 8px 11px;
    text-align: left;
    vertical-align: top;
    min-width: 84px;
  }

  .ProseMirror th {
    background: var(--well);
    font-weight: 600;
    color: var(--heading);
  }

  .ProseMirror td p, .ProseMirror th p { margin: 0; }

  .ProseMirror .selectedCell::after {
    content: "";
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--primary) 14%, transparent);
    pointer-events: none;
  }

  .ProseMirror .tolaria-special-block {
    background: var(--well);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 12px 14px;
    margin: 12px 0;
    font-family: var(--mono-family);
    font-size: 0.85em;
    white-space: pre-wrap;
    color: var(--text);
  }

  .ProseMirror .tolaria-special-badge {
    display: inline-block;
    font-family: var(--font-family);
    font-size: 11px;
    font-weight: 600;
    color: var(--primary);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 6px;
  }

  .ProseMirror .tolaria-inline-math {
    font-family: var(--mono-family);
    font-size: 0.9em;
    background: var(--well);
    padding: 1px 6px;
    border-radius: 6px;
    color: var(--primary);
  }

  .tolaria-find-match {
    background: var(--find-bg);
    border-radius: 3px;
  }

  .tolaria-find-active {
    background: var(--find-active-bg);
    outline: 1.5px solid var(--primary);
    border-radius: 3px;
  }
</style>
</head>
<body>
<div id="editor"></div>
<script>${safeBundle}</script>
</body>
</html>`

await fs.writeFile(outHtml, html, 'utf8')
console.log(`Built ${outHtml} (${(html.length / 1024).toFixed(1)} KB)`)

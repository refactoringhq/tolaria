---
type: ADR
id: "0343"
title: "PDF preview uses the PDF.js legacy build plus webview polyfills"
status: active
date: 2026-12-26
amends: "0182"
---

## Context

ADR 0182 made PDF previews app-owned through the bundled `pdfjs-dist`. Its
default build targets current browsers and calls APIs such as
`Promise.withResolvers`, `URL.parse` and `Map.prototype.getOrInsertComputed`.
On macOS 13 the desktop app runs in the system `WKWebView` (Safari 16.6
WebKit), which lacks them, so PDF.js threw a `TypeError` while starting and
every valid PDF showed the preview error screen (TOL-628, GitHub #1418).
The app sets no `minimumSystemVersion`, so macOS 13 is a supported target, and
raising the minimum would drop those users for one preview surface.

PDF.js also ships a legacy build with core-js polyfills. It covers most of the
gaps but still calls a few newer APIs on the render path:
`Promise.withResolvers`, `ArrayBuffer.prototype.transferToFixedLength` (font
data), `Response`/`Blob.prototype.bytes` (font and CMap fetches),
`ReadableStream` async iteration (text content, decompression) and
`AbortSignal.any`.

## Decision

**The PDF preview loads `pdfjs-dist/legacy/build/pdf.mjs` and runs it in an
app-owned module worker, and `installPdfRuntimePolyfills` adds only those
remaining missing APIs, in both the renderer and the worker, before PDF.js
runs.**

- `src/utils/pdfRuntimePolyfills.ts` defines a polyfill only when the global or
  prototype does not already have it, so current webviews keep their native
  implementations.
- `loadPdfDocument` installs the polyfills, loads the legacy build, starts
  `src/utils/pdfPreview.worker.ts` as a same-origin module worker and hands it
  to PDF.js as a `PDFWorker` port. Destroying the document, or a failed load,
  destroys the loading task and terminates that worker.
- The worker entry imports the polyfill installer before the legacy PDF.js
  worker, so the polyfills exist before PDF.js handles its first message.
- A regression test removes those APIs from the test runtime, installs the
  polyfills and parses a real PDF through the legacy build, so a PDF.js upgrade
  that needs another missing API fails in CI.

## Alternatives considered

- **Raise the minimum macOS version to 14**: simplest, but drops a supported
  Tauri target and every other feature for macOS 13 users because of one
  preview.
- **Pull in core-js for everything**: covers more APIs, but adds a broad
  dependency and global patching to the whole app for a problem that only the
  lazily loaded PDF runtime has.
- **Keep the modern build and polyfill its gaps**: the modern build needs many
  more APIs (`Uint8Array.fromBase64`, Set methods, iterator helpers and more)
  that the legacy build already polyfills.

## Consequences

- Valid PDFs render again on macOS 13 system WebKit; macOS 14+, Windows and
  Linux keep working with native APIs where they exist.
- The legacy build is somewhat larger and a little slower than the modern
  build, and stays lazily loaded off the startup path.
- A PDF.js upgrade must keep the old-WebKit regression test green; a new
  missing API is added to `installPdfRuntimePolyfills` rather than to the app
  globally.

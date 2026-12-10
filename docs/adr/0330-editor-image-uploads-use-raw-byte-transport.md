---
type: ADR
id: "0330"
title: "Editor image uploads use raw byte transport"
status: active
date: 2026-12-10
---

## Context

TOL-549 reports an unhandled `RangeError: Out of memory` on stable 2026.12.4.
The minified stack (BlockNote's file paste/drop handler, then Tolaria's image
upload and its Tauri save) matches `uploadImageFile`. On desktop it turned the
image into a string one byte at a time, base64-encoded it and sent it as a JSON
argument to `save_image`. Measured in V8, that path peaks at about 35 times the
file size (an 8 MB image used about 280 MB, a 64 MB image about 2.3 GB of JS
heap) before the native side sees a byte, so one large paste can exhaust the
webview.

## Decision

**Desktop editor image uploads send raw bytes to `save_image_bytes`, extending ADR 0278's note byte transport to images.**

Desktop editor image uploads call `save_image_bytes` with the file's raw bytes
as the IPC body. The vault path and filename travel in the
`x-tolaria-vault-path` and `x-tolaria-image-filename` headers, base64 UTF-8
encoded (`encodeIpcHeaders`), like the note path in ADR 0278. The command
rejects JSON bodies and missing or malformed headers before writing, then uses
the same attachment path owner and runtime asset-scope sync as `save_image`.
The JSON `save_image` command stays for other callers; browser fixtures keep
their JSON mock and the desktop test bridge translates the byte call.

## Options considered

- **Raw byte body plus base64 headers** (chosen): reuses the ADR 0278 pattern and Tauri's binary IPC body; the webview keeps one copy of the file.
- **Chunked base64 encoding before the JSON call**: removes the per-byte string, but still builds a base64 string and a JSON copy larger than the file.
- **Write the file from its OS path**: clipboard and slash-menu uploads have no file path, only a `File` object.

## Consequences

The webview holds only the file's own bytes; no string copy of the image is
built. The native side still buffers the whole file before writing, so memory
stays proportional to the image size. The save remains a synchronous command,
as before. No storage format, attachment naming or mobile transport changes.
The production event was not reproduced on macOS; stable-release Sentry
follow-up confirms the resolution.

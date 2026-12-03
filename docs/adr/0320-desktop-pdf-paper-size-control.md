---
type: ADR
id: "0320"
title: "Selected paper size reaches the desktop PDF print operation"
status: accepted
date: 2026-12-03
---

## Context

Desktop PDF export previously relied on the operating system print dialog's default paper setting. A renderer `@page` rule alone does not update WebKitGTK's print dialog or its generated PDF dimensions.

## Decision

The renderer asks for A4 or US Letter before export and applies a temporary `@page` size rule while preserving the 18 mm CSS print margin. On Linux, Tolaria creates the WebKitGTK print operation with matching GTK paper settings before opening the existing system dialog. On macOS and Windows, Tolaria keeps the existing system print call and supplies the same temporary page rule; native behavior on those platforms still needs verification.

## Consequences

- The Linux print dialog starts with the paper size chosen in Tolaria, and Save to File produces a PDF with the selected media dimensions.
- The native Linux print operation is configured through the GTK and WebKitGTK versions already used by Tauri.
- The paper size choice is per export; it is not saved as a user preference.

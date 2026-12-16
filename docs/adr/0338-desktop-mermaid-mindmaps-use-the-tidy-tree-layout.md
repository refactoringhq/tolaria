---
type: ADR
id: "0338"
title: "Desktop Mermaid mindmaps use the tidy-tree layout"
status: active
date: 2026-12-16
Platform: desktop
---

## Context

Mermaid 11 lays mindmaps out with `cose-bilkent`, a force layout that puts every branch on a spoke around the root. With many first-level branches the spokes crowd each other and the diagram reads poorly. Tolaria also re-anchors SVG node labels to `text-anchor: middle` after rendering (needed for flowchart and database labels in WebKit), but mindmap labels are already positioned for a start anchor, so the re-anchoring pushed each branch label half its width to the left and cut off labels at the left edge (TOL-590). Users expect the shape other Markdown tools show: the root in the center and branches left and right of it.

Mermaid ships that shape as the official `@mermaid-js/layout-tidy-tree` package (a bidirectional tidy tree), which a host has to install and register with `mermaid.registerLayoutLoaders()`. A note can choose it with `layout: tidy-tree` in its Mermaid config.

## Decision

**The desktop editor registers `@mermaid-js/layout-tidy-tree` and renders mindmaps with it unless the note's Mermaid source chooses a layout itself.**

- `MermaidDiagram.tsx` registers the tidy-tree layout loaders once, next to `mermaid.initialize()`. The package is loaded lazily with Mermaid.
- `src/components/mermaidRenderSource.ts` prepares the source for rendering only: for a `mindmap` whose frontmatter and directives set no `layout`, it inserts `%%{init: {"layout": "tidy-tree"}}%%` right before the `mindmap` statement (after any frontmatter). The note's Markdown never changes.
- Mindmap branch labels keep Mermaid's own anchoring; the label-centering pass still applies to every other node, including the mindmap root.
- The layout is global config in Mermaid, so it is never set in `mermaid.initialize()`: that would also change flowcharts and every other diagram type.
- The web build (`isWebBuild()`) keeps the previous mindmap rendering until web gets its own change. The mobile renderer is separate and unchanged.

## Alternatives considered

- **Set `layout: 'tidy-tree'` in `mermaid.initialize()`**: changes every diagram type that honors `layout`, including flowcharts.
- **Keep `cose-bilkent` and only fix the labels**: labels become readable, but the spoke shape stays crowded and does not match what users expect.
- **Write our own mindmap layout**: duplicates an official, maintained Mermaid package.

## Consequences

- New dependency `@mermaid-js/layout-tidy-tree` (MIT, from the Mermaid team, peer `mermaid ^11 || ^12`), loaded only when a diagram renders.
- A note that wants the old spoke shape can set `layout: cose-bilkent` in its Mermaid frontmatter or init directive.
- Mermaid upgrades should keep the tidy-tree package on a compatible version; `tests/smoke/mermaid-diagram-notes.spec.ts` checks the reported mindmap's shape and that no label is cut off.

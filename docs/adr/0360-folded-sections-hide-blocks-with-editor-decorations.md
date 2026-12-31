---
type: ADR
id: "0360"
title: "Folded sections hide their blocks with editor decorations, not one selector per block"
status: active
date: 2026-12-30
---

## Context

A folded heading or list item hid each block of its section with one selector in a generated stylesheet (`[scope] .bn-block-outer[data-id="…"]`, twice per block). GitHub issue 1424 reported typing in a long note getting slower with every folded heading: 199 ms per key at 1,000 blocks and 754 ms at 2,500 in a macOS WKWebView, against 7 and 13 ms with nothing folded (TOL-689).

Measured on the Linux app under Xvfb (agent-claude, the Linux render gate of ADR 0326), with 3 of 10 sections folded, a key took 489 ms at 1,000 blocks and 6.7 s at 2,500, against 69 and 168 ms unfolded. Two costs added up:

- Every edit re-ran the collapsed-section sync, which rewrote the same stylesheet text, so WebKit restyled the whole note on every key.
- Even with the rewrite gone, every key still restyles the whole note for other reasons (focus and caret state on ancestors). Each block was then matched against every hidden-block selector: 2,500 blocks against 1,500 selectors took about 1.9 s per restyle, 4.6 s per key. The sync's JavaScript took about 8 ms per frame and the stalls happened in frames that ran no long script, so the cost was the restyle itself; hiding the same blocks with one rule (this decision) brought the key back to 184 ms.

## Decision

- A ProseMirror plugin (`createTolariaCollapsedSectionsExtension`, registered with the rich editor) keeps the set of hidden blocks and renders it as node decorations that set `data-tolaria-collapsed-hidden` on each hidden block's outer element. The collapsed-sections stylesheet hides all of them with one rule.
- The renderer still decides what is hidden, from the document and the rendered blocks as before, and pushes a new set with a meta-only transaction (no document change, not in undo history, no `onChange`) only when the set differs. Inline edits map the decorations without scanning the document. Structural edits rebuild the markers by ID, including replacements that reuse an ID. A version counter tells the renderer to check boundaries even when more typing arrives before the next frame.
- The plugin marks collapsed headings with `data-tolaria-collapsed-heading`. The ellipsis and its hover state each use one rule across all folds. The hovered inline element carries the hover marker.
- The stylesheet is written only when its text changes.
- An editor created without the plugin still gets the per-block selectors, so folding keeps working there.

## Alternatives considered

- **Only stop rewriting an unchanged stylesheet.** Fixed 1,000 blocks (489 to 89 ms) but left 2,500 blocks at 4.6 s per key, because other restyles still matched every block against every selector.
- **Set the attribute on the blocks' DOM directly.** ProseMirror owns that DOM: it reads attribute mutations on block nodes as content changes and redraws them, dropping the attribute.
- **One rule with an `:is()` list of ids.** Still compares each block with every hidden id on every restyle.
- **Sibling-range selectors from each folded heading to the next heading.** Each block would scan its preceding siblings on every restyle, the same quadratic cost.

## Consequences

At 2,500 blocks with 3 of 10 sections folded the Linux app types at about the speed of the same note with nothing folded (184 against 176 ms per key in one before/after run; docs/PERFORMANCE.md has the repeats). Folding, unfolding and nested folds behave as before: the hidden set is computed the same way. A block added inside a folded section is hidden one frame later, as with the stylesheet. The fold state still lives in the per-editor store; the plugin only renders it.

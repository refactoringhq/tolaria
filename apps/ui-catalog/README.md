# Tolaria UI Catalog

A private, living UI catalog for **Tolaria Desktop** and **Tolaria Web**, automatically updated from the real applications.

## Design Principles

- **Strict Desktop vs. Web separation**: Dedicated platform switcher, separate flows, separate capture targets, and explicit source badges (`Desktop App`, `Desktop Native`, `Web App`, `Cloud Page`, `Email Template`, `Website`, `External`, `Planned`).
- **Scenarios in version control, visuals generated automatically**: Flows and permanent screen keys live in `scenarios/`. Screenshots are captured from running products and never hand-drawn.
- **AGPL / proprietary boundary preserved**: Public `tolaria` captures Desktop, Web App, and public Website screens. Private `tolaria-cloud` captures real hosted pages (`worker/src/*Pages.ts`) and HTML emails (`worker/src/emails.ts`) via `tolaria-cloud/tools/ui-catalog-capture/capture.mjs` and emits a standard fragment that merges cleanly here.
- **Three ways to explore**: **Flows** (arrow-key sequential walkthrough), **Screens** (searchable grouped thumbnail gallery), and **Changes** (Argos-style visual diff review queue with Split Slider, Side-by-Side, Pixel Diff Heatmap, and Onion Skin).
- **Connected design proposals**: Compare **Current** (live build), **Proposed** (design exploration from Claude, Codex, or Pencil), and **Previous** (last reviewed baseline) per screen, viewport, and theme.

## Commands (from repo root)

```bash
# Validate the Desktop + Web scenario registry
pnpm ui-catalog:validate

# Capture real screenshots (run separately or together)
pnpm ui-catalog:capture:desktop
pnpm build:web && pnpm ui-catalog:capture:web
pnpm docs:build && pnpm ui-catalog:capture:site
# The same with the website's pages about the hosted version, before they are published
(export PREVIEW_HOSTED_PAGES=1; pnpm docs:build && pnpm ui-catalog:capture:site)

# Optional: capture private tolaria-cloud pages & emails from sibling checkout
node ../tolaria-cloud/tools/ui-catalog-capture/capture.mjs \
  --tolaria . \
  --out ./apps/ui-catalog/data/fragments/web-cloud

# Merge all fragments, compute visual diffs against baselines, emit catalog.json
pnpm ui-catalog:merge

# Launch the interactive UI Catalog locally (with live Mark Reviewed & Proposal upload)
pnpm ui-catalog:dev

# Promote reviewed captures to baseline from CLI
pnpm ui-catalog:approve                     # all platforms
pnpm ui-catalog:approve --platform desktop  # desktop only
pnpm ui-catalog:approve --screen invite.email

# Attach a design exploration proposal from CLI
node --experimental-strip-types apps/ui-catalog/engine/cli.ts propose \
  --screen invite.compose \
  --viewport desktop \
  --theme light \
  --image ./proposal.png \
  --title "Simplified share invite form" \
  --author "Luca" \
  --linear "TOL-700"

# Build static viewer + run catalog unit tests
pnpm ui-catalog:build
pnpm ui-catalog:test
```

## Deploying privately to `ui.tolaria.md` (Cloudflare Workers + R2 + Access)

1. Create the R2 bucket once: `wrangler r2 bucket create tolaria-ui-catalog`
2. Protect `ui.tolaria.md` with Cloudflare Access using `worker/cloudflare-access.example.json`.
3. Upload `apps/ui-catalog/public/catalog-data/` to `r2://tolaria-ui-catalog/latest/` (e.g. via `aws s3 sync` against the R2 S3 endpoint or `wrangler r2 object put`).
4. Build and deploy the Worker:
   ```bash
   pnpm ui-catalog:build
   cd apps/ui-catalog && wrangler deploy
   ```

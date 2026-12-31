# Tolaria Live UI Catalog

A private, **screenshot-free interactive UI catalog** for **Tolaria Desktop** and **Tolaria Web**, rendering the **real Tolaria components, real app shells, real Cloud Worker HTML, and real email templates live**.

## Design Principles

- **Real components, zero screenshots**: Every implemented Desktop and Web App screen mounts real React components from `src/` inside an isolated sandbox iframe (`sandbox.html`) backed by in-memory typed network/store shims.
- **Strict Desktop vs. Web separation**: Dedicated platform switcher, separate flows, separate Desktop (`mock`) vs. Web (`TOLARIA_HOSTED`) runtimes, and explicit source badges (`Desktop App`, `Web App`, `Cloud Page`, `Email Template`, `Website`, `External Handoff`).
- **AGPL / proprietary boundary preserved**: Private `tolaria-cloud` exports its real HTML+CSS documents (`worker/src/*Pages.ts` and `worker/src/emails.ts`) via `tolaria-cloud/tools/ui-catalog-capture/exportHtml.mjs` in ~200 ms with no Playwright. The catalog engine sanitizes them (script-free, static Light/Dark tokens) into private R2 behind Cloudflare Access.
- **Four ways to inspect**:
  - **Flows** *(default)* — Step-by-step interactive journeys with arrow keys, responsive Desktop/Tablet/Phone + draggable width handle, Light/Dark, Reset, Standalone DevTools tab, and collapsible **Inspect** drawer (live controls + real callback event log).
  - **Screens** — Searchable directory grouped by flow and source.
  - **Components** — Interactive workbench for `src/components/ui/*`, `web-chrome/*`, `sharing/*`, workspace dialogs, and semantic tokens with live prop controls, event log, and "Used in flows" backlinks.
  - **Recent** — Git-driven list of screens whose underlying components changed in recent commits.

## Reliability Guardrails

1. **Same-repo TypeScript check (`pnpm ui-catalog:build`)**: Every Desktop/Web harness imports real components and domain types directly from `src/`, failing immediately on prop or schema drift.
2. **1-to-1 Scenario ↔ Live Mount gate (`pnpm ui-catalog:validate`)**: Fails CI if any `desktop-app`, `web-app`, or `web-site` scenario lacks a live mount or if a stale mount points to a removed scenario.
3. **Playwright render-health smoke (`pnpm ui-catalog:health`)**: Boots every component-mounted scenario, Components workbench story, and representative Desktop/Web app-shell scenario, asserting zero uncaught exceptions, zero `console.error`, zero failed HTTP responses, and non-empty DOM.

## Commands (from repo root)

```bash
# Validate scenario registry + 1-to-1 live mount coverage
pnpm ui-catalog:validate

# Optional: export 40 real Cloud & Email HTML docs from sibling tolaria-cloud checkout (~200 ms)
node ../tolaria-cloud/tools/ui-catalog-capture/exportHtml.mjs --tolaria .

# Optional: build public site pages (including hosted preview pages) for live site.* screens
(export PREVIEW_HOSTED_PAGES=1; pnpm --filter @tolaria/landing build:tolaria-md && pnpm docs:build)

# Build live catalog manifest (ingests cloud-docs, syncs built site, indexes recent Git changes)
pnpm ui-catalog:merge

# Launch live interactive UI Catalog locally
pnpm ui-catalog:dev

# Typecheck, build multi-page bundle (index.html + sandbox.html), run unit tests & render-health smoke
pnpm ui-catalog:build
pnpm ui-catalog:test
pnpm ui-catalog:health
pnpm ui-catalog:stats
```

## Deploying privately (Cloudflare Workers + R2 + Access)

1. Protect the catalog domain behind Cloudflare Access (`REQUIRE_ACCESS = "true"`).
2. Upload `apps/ui-catalog/public/catalog-data/` (`catalog.json`, sanitized `cloud-docs/*.html`, optional `site/`) to `r2://tolaria-ui-catalog/latest/`.
3. Build `pnpm ui-catalog:build`, remove `dist/catalog-data` and `dist/assets/*.map` so only the UI + sandbox shell goes to `ASSETS`, then deploy with `wrangler deploy`.

---
type: ADR
id: "0345"
title: "Living interactive UI catalog with separated Desktop and Web live mounts"
status: active
date: 2026-12-28
---

## Context

Tolaria spans two distinct primary shells built from shared React/BlockNote code — **Tolaria Desktop** (Tauri shell with local multi-vault management, Git sync/history, MCP setup, CLI AI agents, export folder settings, and permanent deletion) and **Tolaria Web** (static browser bundle against the remote collaboration server, plus hosted account, billing, onboarding, invitation, recovery, and transactional email surfaces in the private `tolaria-cloud` repository, plus public marketing/legal pages).

An initial iteration captured static PNG screenshots via Playwright and ran pixel diffs. While faithful to rendered pixels, static screenshots prevented interactive inspection (clicking buttons, opening menus/dialogs, typing in forms, testing responsive widths, toggling state knobs) and added heavy Playwright capture churn and binary storage overhead.

## Decision

**Host the Tolaria Living Interactive UI Catalog inside the private `refactoringhq/tolaria-ui` repository (Tolaria UI Studio) as a screenshot-free, live interactive catalog unified with interactive device prototypes and flow boards, mounting real Tolaria components directly from `refactoringhq/tolaria` alongside sanitized Cloud HTML and email templates inside isolated sandbox iframes.**

- **Unified UI Studio without code duplication**: `tolaria-ui/catalog/` resolves a sibling checkout of `refactoringhq/tolaria` (`TOLARIA_SRC`, `../tolaria`, or `../tolaria-src`, pinned via `tolaria.lock`) and compiles directly against `tolaria/src/`, `tolaria/packages/protocol/`, `tolaria/src/index.css`, and `tolaria/node_modules`. This keeps the public `tolaria` repository focused on shipping apps while unifying live shipped surfaces (`/catalog/`) with target prototypes (`/prototypes/*`) and flow boards (`/journeys/*`) in one private studio at `https://tolaria-ui.lucaron.in`.
- **Real components & real app shells (hybrid)**: Dialogs, menus, notices, drawers, and panels import and render real components directly from `tolaria/src/components/*` inside `catalog/sandbox.html`, backed by a typed in-frame Virtual Hosted Backend (`catalog/src/sandbox/virtualBackend.ts`) that intercepts `/api/*` and `/v1/*` in memory so real hooks and stores (`accountStore`, `sharingStore`, `deletedNotesStore`, `noteHistoryClient`) stay unmodified. Full workspace, editor, and collection screens lazy-boot the real `tolaria/src/App.tsx` shell in disposable Desktop or Web mode.
- **Strict Desktop vs. Web separation**: Scenarios remain strictly separated in `tolaria-ui/catalog/scenarios/` (`desktopFlows.ts` vs. `web*.ts`) with explicit platform tabs and source badges (`Desktop App`, `Web App`, `Cloud Page`, `Email Template`, `Website`, `External Handoff`).
- **AGPL / proprietary boundary preserved without Playwright**: `tolaria-cloud/tools/ui-catalog-capture/exportHtml.mjs` executes the real `worker/src/*Pages.ts` and `worker/src/emails.ts` functions directly in Node (~200 ms) and emits raw HTML documents into `tolaria-ui/catalog/data/cloud-docs/`. `tolaria-ui/catalog/engine/htmlSanitizer.ts` strips active scripts, neutralizes links/forms, stamps static Light/Dark theme attributes, and publishes them strictly to the private R2 bucket behind Cloudflare Access, served under `default-src 'none'` + `frame-ancestors 'self'` and mounted in zero-script `<iframe sandbox="">` frames.
- **Structural reliability guardrails (run inside `tolaria-ui`)**:
  1. Cross-repo `tsc --noEmit` + Vite multi-page build against `refactoringhq/tolaria` catches component prop or protocol drift.
  2. `pnpm validate` enforces 1-to-1 coverage between `catalog/scenarios/` and `catalog/scenarios/liveMounts.ts` + `catalog/src/sandbox/`.
  3. `pnpm health` runs a Playwright render-health smoke test asserting zero uncaught exceptions, zero `console.error`, zero failed HTTP responses, and non-empty DOM across the unified studio portal, live mounts, app shells, Cloud docs, site pages, and the Components workbench.
  4. Lightweight Git history matching (`catalog/engine/gitHistory.ts`) powers the **Recent** view without storing baseline PNGs or pixel-diff artifacts.
- **Dedicated Components workbench & Inspect drawer**: A built-in **Components** tab (`src/components/ui/*`, `web-chrome/*`, `sharing/*`, dialogs, design tokens) and collapsible **Inspect** drawer provide live prop/state controls, an interactive callback/navigation event log, free viewport width resizing, and bidirectional links between Flows and Components.

## Options considered

- **Unified private `refactoringhq/tolaria-ui` Studio compiling real `tolaria` components (chosen)**: Unites live shipped Desktop/Web surfaces with target iPhone/iPad/macOS prototypes and journey boards under one private domain behind Cloudflare Access, removes design-tooling churn from the public app repo, and preserves compile-time safety against real components.
- **Keep `apps/ui-catalog` inside public `refactoringhq/tolaria`**: Splits UI review artifacts across two repos (`tolaria/apps/ui-catalog` and `tolaria-ui`) and couples design catalog build dependencies to the core app CI pipeline.
- **Playwright PNG screenshot capture + pixel-diffing**: Accurate snapshots, but non-interactive, slow to refresh, and noisy to maintain across hundreds of variants.
- **External Storybook installation**: Strong for isolated UI primitives, but adds heavy dependency/bundler friction alongside React 19 + Tailwind v4 + Vite 7 and does not naturally unify connected Flows, full app shells, Cloud pages, and emails.

## Consequences

- Every new user-facing screen or meaningful UI state in Desktop or Web registers its scenario in `tolaria-ui/catalog/scenarios/` and adds its live mount in `tolaria-ui/catalog/scenarios/liveMounts.ts` + `tolaria-ui/catalog/src/sandbox/`.
- Generated runtime data stays gitignored inside `tolaria-ui` (`catalog/public/catalog-data/`, `catalog/data/`, `catalog/.generated/`, `dist/`).
- Only external third-party surfaces (Stripe Checkout) remain unmounted and explicitly badged as `External Handoff`.

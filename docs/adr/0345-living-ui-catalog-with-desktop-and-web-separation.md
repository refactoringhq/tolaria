---
type: ADR
id: "0345"
title: "Living UI catalog with separated Desktop and Web capture pipelines"
status: active
date: 2026-12-27
---

## Context

Tolaria now spans two distinct primary shells built from shared React/BlockNote code — **Tolaria Desktop** (Tauri shell with local multi-vault management, Git sync/history, MCP setup, CLI AI agents, and desktop-only Settings) and **Tolaria Web** (static browser bundle against the remote collaboration server, plus hosted account, billing, onboarding, invitation, recovery, and transactional email surfaces in the private `tolaria-cloud` repository, plus public marketing/legal pages).

Reviewing the entire interface across both platforms, themes (Light/Dark), viewports (Desktop/Tablet/Phone), and edge-case flows (expired invitations, revoked public links, payment failures, interrupted sessions, seat caps, GitHub connection errors) previously required either opening each flow manually or reading disconnected static mockups that drifted from the real app.

## Decision

**Build a private, living UI catalog in `apps/ui-catalog` that keeps Desktop and Web strictly separated at the registry, capture, diff, and UI levels, while keeping proprietary cloud templates inside `tolaria-cloud`.**

- **Declarative scenario registry, automated visuals**: Flows and screen stops live in version-controlled TypeScript registries (`apps/ui-catalog/scenarios/desktopFlows.ts` and `apps/ui-catalog/scenarios/webFlows.ts`) with stable dot-separated keys (e.g., `desktop.workspace.default`, `invite.email`, `sharing.link-edit`), descriptions, roles, and provenance (`desktop-app`, `desktop-native`, `web-app`, `web-cloud`, `web-email`, `web-site`, `external`, `planned`). Screenshots are never hand-drawn; they are generated automatically from the running products.
- **Strict Desktop vs. Web separation**: Desktop captures run against the desktop Vite target (`apps/ui-catalog/capture/desktop.capture.spec.ts`) with desktop capabilities enabled; Web App captures run against the built static web bundle (`apps/web/dist`), the real `apps/server`, and `ShareFront` (`apps/ui-catalog/capture/web.capture.spec.ts`); Website captures run against the built landing/docs site. Native captures remain labeled distinctly from browser-mode previews.
- **AGPL / proprietary boundary preserved**: `tolaria-cloud` never leaks proprietary source code into `refactoringhq/tolaria`. Instead, `apps/ui-catalog/engine/manifestMerger.ts` ingests standard JSON capture fragments (`fragment.json` + PNG assets). A sibling capture adapter in `tolaria-cloud/tools/ui-catalog-capture/` imports the real `worker/src/*Pages.ts` and `worker/src/emails.ts` renderers, captures them via Playwright, and emits a fragment that merges into the unified catalog.
- **Zero-dependency visual diffing & baseline review**: `apps/ui-catalog/engine/pngCodec.ts`, `pixelDiff.ts`, and `baselineEngine.ts` decode/encode PNGs using Node's built-in `zlib`, compute perceptual YIQ pixel diffs and heatmap overlays against the last reviewed baseline, and track review approvals (`Current` vs. `Previous` vs. `Proposed` design explorations) without introducing native image-processing binaries.
- **Custom Tolaria-styled viewer & private hosting**: `apps/ui-catalog/src/` renders a three-view React + Vite application (`Flows`, `Screens`, `Changes`) using Tolaria's own palette and shadcn/ui primitives, permanent deep-linkable URLs, arrow-key flow stepping, interactive before/after comparison modes (Split Slider, Side-by-Side, Pixel Diff Heatmap, Onion Skin), and connected design proposals. A ready-to-deploy Cloudflare Worker + R2 + Access package (`apps/ui-catalog/worker/`) serves `ui.tolaria.md` privately.

## Options considered

- **Custom catalog viewer + Playwright capture + fragment merge** (chosen): Reviews complete connected user journeys across Desktop, Web App, Cloud pages, and Emails with permanent URLs, baseline diffs, and design proposals, while reusing existing Playwright and `apps/server` infrastructure.
- **Storybook as the primary catalog**: Strong for isolated UI primitives, but costly and brittle for full multi-user journeys, server-rendered Worker pages, and transactional emails.
- **Hand-maintained mockup artifacts**: Fast to sketch initially, but immediately drifts from shipped components and misses real layout/theme regressions.

## Consequences

- Every new user-facing screen or meaningful edge-case state in Desktop or Web should register a scenario in `apps/ui-catalog/scenarios/` and add or update its capture step.
- Generated capture binaries and merged catalog artifacts stay gitignored (`apps/ui-catalog/public/catalog-data/` and `apps/ui-catalog/data/`); CI uploads them to R2 (or CircleCI artifacts) and refreshes the catalog automatically on `main` and nightly schedules.
- Unimplemented or third-party states (such as Stripe-hosted checkout or planned trash/undo flows governed by ADR 0045) remain explicitly badged as `external` or `planned` instead of being faked.

---
type: ADR
id: "0328"
title: "GPU-based Linux WebKit rendering safeguards"
status: active
date: 2026-12-07
---

## Context

ADR 0141 applies Linux WebKit rendering safeguards according to whether Tolaria starts as a native Wayland application or as a sealed AppImage. The safeguards avoid known startup failures, but disabling WebKit's accelerated renderer can make large windows lag. TOL-511 showed that an AMD Radeon system renders responsively with WebKit's defaults, so the safeguards should also account for the detected GPU vendor.

## Decision

Tolaria uses WebKit's accelerated renderer by default when it detects an AMD or Intel GPU. For other or undetected GPU vendors, native Wayland launches set `WEBKIT_DISABLE_DMABUF_RENDERER=1` by default, while AppImage launches set both `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `WEBKIT_DISABLE_COMPOSITING_MODE=1` by default. Setting `TOLARIA_WEBKIT_SAFE_RENDERING=1` restores the applicable launch-type safeguards on AMD and Intel systems. User-provided WebKit environment values take priority over Tolaria's defaults, per variable.

## Alternatives considered

- **Select defaults by GPU vendor and launch type** (chosen): AMD and Intel systems retain acceleration while other GPUs keep the existing safeguards. The explicit safe-rendering override lets AMD and Intel users restore those safeguards when needed.
- **Keep safeguards on every GPU**: preserves the previous conservative behavior, but leaves AMD and Intel systems on a slower CPU-rendered path.
- **Remove safeguards for every GPU**: avoids forcing CPU rendering, but reopens known rendering failures on other GPUs and in AppImage launches.

## Consequences

AMD and Intel systems use WebKit's accelerated renderer by default for both native Wayland and AppImage launches. Other and undetected GPUs retain the ADR 0141 safeguards for each launch type. Users can opt AMD or Intel systems into those safeguards with `TOLARIA_WEBKIT_SAFE_RENDERING=1`; any non-empty user-provided WebKit safeguard value remains authoritative and is not overwritten.

The policy depends on GPU vendor detection and distinguishes native Wayland from AppImage startup. Future changes should preserve user environment overrides and revisit the defaults if WebKitGTK or the affected drivers change.

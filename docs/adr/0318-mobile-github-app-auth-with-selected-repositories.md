---
type: ADR
id: "0318"
title: "Mobile GitHub App auth with installation-selected repositories"
status: accepted
date: 2026-12-02
platform: mobile
---

## Context

Mobile GitHub sign-in used a classic OAuth client and the broad `repo` scope.
The mobile Git workflow already uses SecureStore on iOS and injects its token
only into GitHub HTTPS requests. Desktop Git remains delegated to system Git
credentials under ADR-0056.

## Decision

Mobile sign-in defaults to the Refactoring organization's public GitHub App
client ID, with `EXPO_PUBLIC_GITHUB_CLIENT_ID` retained as a build-time
override. The Device Authorization Flow requests `offline_access` for expiring
user tokens and refresh tokens and never embeds an App secret. Repository
selection comes from the user's GitHub App installations; the picker lists only
repositories returned by those installations. GitHub enforces installation
selection and Contents permission on subsequent Git-over-HTTPS requests.

Existing classic OAuth sessions remain stored and usable until the user
reconnects. The UI prompts those users to reconnect, and a successful App
sign-in replaces the saved session. Refresh requests use the matching client ID
for the session's provider. Adding repositories later opens GitHub's
installation settings.

Tokens and refresh tokens remain in the native SecureStore adapter with
device-only accessibility. No private key or client secret is shipped in the
application. Desktop/Tauri authentication is unchanged.

## Consequences

- New mobile connections are constrained by App installation selections rather
  than the classic OAuth `repo` scope.
- The public client ID may ship in the app; no private key or client secret may.
- Existing OAuth users continue syncing during migration and are prompted to
  reconnect to the App.
- Device authorization and token refresh reuse the existing mobile SecureStore
  and Git transport.

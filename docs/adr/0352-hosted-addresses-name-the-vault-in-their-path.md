---
type: ADR
id: "0352"
title: "On the hosted front the path alone says whose vault a page shows; the query names the note"
status: active
date: 2026-12-28
amends: "0284"
---

## Context

The web build keeps its location in the query, as `/?vault=<slug>&note=<path>&view=<file>`
(ADR 0284). The slug is the vault's name among the vaults the app knows, which made sense
when one page could have several of them. On Tolaria's hosted front a page has exactly one:
the person's own at `/`, somebody else's at `/vaults/<id>/`, a public note at
`/links/<token>/`. The app didn't know the real name when it wrote the address, so every
address there said `vault=demo-vault-v2`, the name of the demo the shell starts with. People
copy these addresses, and the first one somebody with a new vault sees is
`/?vault=demo-vault-v2&note=get-familiar-with-tolaria.md`.

## Decision

**On the hosted front the query leaves the vault out. An address that still names one opens
its note all the same, and loses the name once the page has opened.**

`routeVaultSlug` answers null there and `routeMatchesVault` accepts every name, because the
path has already decided. Everything else of ADR 0284 stays: a query instead of a path, one
history entry per note, and back and forward walking them. Other vault servers keep the
name, since the app there may know more than one vault.

## Alternatives considered

- **Write the vault's real name.** Names change and can be anything, so old addresses would
  stop matching, and the name of a shared vault would end up in addresses its guests pass on.
- **Drop the parameter everywhere.** A web build on another server can still switch between
  vaults, and there the name decides which one an address means.

## Consequences

- Addresses are shorter, and a copied one says nothing about the vault's name.
- Addresses copied before this keep working.

### What triggers re-evaluation

- One page of the hosted front shows more than one vault.

---
type: ADR
id: "0316"
title: "Web AI chat through the account's model key on the hosted front"
status: active
date: 2026-11-30
---

## Context

TOL-423 lets a Tolaria Web user open the AI panel, ask a question about their notes and get an answer grounded in them, with wikilinks that open the notes. The desktop AI panel talks to local coding agents (CLI subprocesses with MCP) or to direct model targets (ADR 0266, the "0108" of its id field) whose keys live in a local app-data file. Neither exists in a browser: there are no subprocesses, and a key kept in the browser could be read by any script on the page.

Luca decided on TOL-423 (30 Nov 2026, option a): the model key is stored per account on the server, the Front Worker (tolaria-cloud) makes the model calls and streams the replies, and the key never stays in the browser. No hosted credits path exists yet, so a user-supplied key is the only source.

Three comparable note-grounded chats were checked for the interaction:

- **Notion AI** opens as a right-hand sidebar, takes the current page as context by default, lets the user add pages with `@`, and cites the pages an answer comes from.
- **Reflect** answers from the notes selected by the search filters and the current note.
- **Craft Assistant** works in a side panel on the open document and can reference other documents by mention.

All three keep the chat beside the note, start from the open page and add others by mention, and link the sources. Tolaria's AI panel already has that shape: it sends the active note and the notes the user references with `[[` in the prompt, and renders `[[Note]]` in answers as links that open the note.

## Decision

**On Tolaria Web the AI panel's only target is the account's model. The browser sends each chat turn (system prompt with the note context, and the message) to the hosted front's `/api/ai/chat`; the front adds the key it stores for the account, calls the provider and streams the reply back as server-sent events. Settings → AI shows a form that sends the key to `/api/ai/model` once and only ever shows its last characters. The contract is `docs/web/ai-chat-api.md`.**

- **Target.** `src/lib/accountAi/`. When the web build talks to a server (`accountAiActive()`, as for sharing), `useSettings` lays the account's model over the settings as the only AI provider (`api_key_storage: 'account'`) and the default target; it is never written to the saved settings. The existing AI panel, workspace target picker and readiness logic then work unchanged. Before a model is saved the target still exists ("Tolaria · AI"), so a question fails with a clear error instead of falling back to a desktop agent or the browser mock.
- **Turn.** `streamAiModel` sends account targets to `streamAccountAiModel`, which relays `TextDelta` events and ends on `Done`. A refused request, a stream `Error` event, a network failure or a stream that ends without `Done` all end the turn with a localized error (`ai.accountModel.error.*`) and no made-up text. A page that already knows the account has no key fails at once, without a request.
- **Prompt.** The account model has no tools, so it gets its own system prompt: answer from the notes in the context, name each note used as `[[Note Title]]`, say so when the notes do not contain the answer. The context snapshot is the desktop's, without the preamble that promises MCP tools.
- **Providers.** Anthropic, OpenAI, Gemini and OpenRouter. Local and custom OpenAI-compatible endpoints are not offered, because the front would have to call an address the user chose.
- **Hidden on web.** Coding agents, the agent onboarding prompt, the default-target picker, the agent/local/API setup tabs and the MCP config button. Safe / Power User is already replaced by "Chat" for model targets.
- **Private notes.** Tolaria has no private-note flag yet, so nothing is filtered; the context is what the user has open or references.

## Options considered

- **Account key on the front, front proxies the model** (chosen): the key never reaches a page script, and the same path can later carry hosted credits.
- **Browser-side key (BYOK)**: no server work, but the key sits in browser storage and every provider must allow browser CORS. Rejected by Luca.
- **Model calls from the vault server (`apps/server`)**: the vault server is per-vault and open source; accounts and the agent API gateway belong to the private front (`docs/web/licensing-boundary.md`).

## Consequences

- The web client is complete in this repository; the hosted front must implement `docs/web/ai-chat-api.md` (key storage per account, encrypted at rest, and the provider calls) in tolaria-cloud before the feature works on the hosted site. Until then the settings form says AI chat isn't available on this server.
- PostHog gets `account_ai_key_saved` (provider only), `account_ai_key_removed` and `account_ai_chat_finished` (`done` or the error code); no key, prompt or reply.
- Hosted credits, if decided later, are another way for the front to pay for `/api/ai/chat`; the browser contract does not change.

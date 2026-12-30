# AI chat API of the hosted front (TOL-423)

The browser side of Tolaria Web's AI chat ([ADR 0316](../adr/0316-web-ai-chat-through-the-account-model-key.md)). The hosted front (the Worker of `tolaria-cloud`) serves these routes on the page's own origin, authenticated by the session cookie like `/api/shares`. The web shell calls them from `src/lib/accountAi/accountAiApi.ts`; `apps/web/tests/aiFront.ts` is the stand-in the browser tests use.

The front stores **one model key per account**, encrypted at rest, and never returns it. It makes every model call itself. The browser sends the key once, when the user saves it.

## Limits

The shell checks these before sending and the front must enforce them itself: `modelId` at most 200 characters, `apiKey` at most 1,000, both non-empty after trimming; `provider` from the list below; a chat turn's `message` non-empty and `message` plus `system` at most 1,000,000 characters. The shell gives up a stream with one event longer than 1,000,000 characters. The front should also cap the request body and the time a turn may run.

## Errors

Every non-2xx answer is JSON: `{ "error": { "code": "<code>", "message": "<text for logs>" } }`. The shell knows these codes:

| Code | When | Status |
|---|---|---|
| `no_key` | `/api/ai/chat` for an account with no saved key | 409 |
| `invalid_key` | The provider refused the key (401/403 from the provider), when saving or chatting | 400 on save, 502 on chat |
| `invalid_request` | Unknown provider, empty model or key, a model the provider doesn't know (when saving), message too large | 400 |
| `no_credit` | The provider says that the account of the key has no credit left | 502 |
| `rate_limited` | The front's own limit, or the provider's 429 | 429 |
| `provider_failed` | The provider failed or timed out | 502 |

Any other code is shown as a generic failure. A 401, 404 or 503 without a known code means "no AI API here" and the shell says AI chat isn't available on this server (this is what the front's catch-all `/api/*` 404 gives today).

## `GET /api/ai/model`

The account's model, or `null`.

```json
{ "model": { "provider": "anthropic", "modelId": "claude-sonnet-5-6", "keyHint": "x7Qa" } }
```

`provider` is one of `anthropic`, `open_ai`, `gemini`, `open_router`. `keyHint` is the key's last 4 characters. Never the key.

## `PUT /api/ai/model`

```json
{ "provider": "anthropic", "modelId": "claude-sonnet-5-6", "apiKey": "sk-ant-…" }
```

Replaces the account's model and key. The front should check the key with one cheap provider call and answer `invalid_key` if the provider refuses it. Answers like `GET`.

## `DELETE /api/ai/model`

Deletes the key and model. `204`.

## `POST /api/ai/chat`

```json
{ "system": "<system prompt with the note context, or null>", "message": "<the user's turn, with history and referenced notes>" }
```

The front reads the account's provider, model and key, calls the provider with streaming (Anthropic Messages, OpenAI Chat Completions, Gemini's OpenAI-compatible endpoint, OpenRouter), and answers `200` with `content-type: text/event-stream`. Each event is one `data:` line with one JSON object:

```text
data: {"kind":"TextDelta","text":"The launch is on 14 March, according to "}

data: {"kind":"TextDelta","text":"[[Launch Plan]]."}

data: {"kind":"Done"}
```

- `{"kind":"TextDelta","text":"…"}`: the next piece of the answer.
- `{"kind":"Error","code":"<code>"}`: the provider failed after the stream started; the turn ends. Codes as above.
- `{"kind":"Done"}`: the answer is complete. A stream that ends without `Done` is shown as a failure: the turn ends with an error after whatever text arrived, never as a complete answer.

Failures before the first byte use the JSON errors above. The front never sends the key, provider error bodies or headers to the browser, and keeps no prompt or answer. Requests count against the account's rate limit.

# Tolaria remote protocol, version 1.15

The HTTP protocol between a Tolaria client and a server that hosts one vault as a git repository. It is written so that anyone can implement a compatible server (self-hosting) or client. The reference implementation is `apps/server`; the wire types are in `packages/protocol/src/index.ts` and are the source of truth when this document and the code disagree.

Status: spikes S3 (TOL-5) and S4 (TOL-8). The file API and the collaboration channel below are implemented and tested. Version 1.1 added the collaboration channel; it changed nothing in the file API of 1.0. Version 1.2 added the change feed (`GET /v1/changes`); it changed nothing in 1.1's file or collaboration API. Version 1.3 added remote image import (`POST /v1/attachments/imports`) and the `remote_unavailable` error code; it changed nothing else. Version 1.4 added the wikilink rewrite of `POST /v1/rename` (`rewriteLinks`, `title`, `oldTitle`); a rename without them works as in 1.0. Version 1.5 changed which side of a collaboration fork becomes the conflict copy: the live document keeps its edits and `meta.conflictCopy` names the copy of the incoming file (see "What the server does with a document"); nothing else changed. Version 1.6 added rate limits and websocket limits: the `rate_limited` error code with `Retry-After`, the `429` refusal of a websocket upgrade, and the `4408` close code of an idle connection (see "Limits"); a client within the limits sees no change. Version 1.7 added folder renames (`POST /v1/folders/rename`, capability `folders.rename`); nothing else changed. Version 1.8 added creating and deleting folders (`POST /v1/folders`, capability `folders.create`; `POST /v1/folders/delete`, capability `folders.delete`); nothing else changed. Version 1.9 added access tickets (capability `access.tickets`, see "Access tickets"): a front end that holds the token gives other users a role on the vault or on single notes, the `forbidden` error code, `POST /v1/access/revocations`, the `4403` close code, and `access` in `GET /v1/vault`; a client with the token sees no change. Version 1.10 added the optional `author` of an access ticket (capability `access.authors`): the commits a subject's changes cause name it in a `Co-authored-by` trailer; a ticket without it, and the token, see no change. Version 1.11 added note history (capabilities `history.read` and `history.restore`, `GET /v1/history/<path>` and `POST /v1/restore`); nothing else changed. Version 1.12 reserved the `link:` subject prefix for public-link visitors, whose tickets carry exactly one note grant (see "Public-link visitors"); every other ticket sees no change. Version 1.13 added the list of deleted notes (capability `history.deleted`, `GET /v1/deleted`) and `ifAbsent` in `POST /v1/restore`, which brings a note back only while nothing is in its place; a restore without it works as in 1.11. Version 1.14 lets a grant say which note it means and not only which path (capability `access.places`): the optional `at` of a grant, `POST /v1/access/places`, the `Tolaria-Access-Moved` header, `id` and `was` in the grants of `GET /v1/vault`, and `checkpoint` in the answer to a delete (see "Grants that follow their note"); a ticket without `at` works as in 1.13. Version 1.15 opens the images of a shared note to those who have only the note (capability `access.images`, see "Images of shared notes"), and commits say in a trailer whether people with the whole vault or guests wrote them; nothing else changed.

## Design rules

- **Files stay files.** A vault is a git repository of markdown notes and attachments. The server never stores a note in a form git and the desktop app cannot read.
- **Every file has a revision.** The `etag` of a file is its git blob id (`sha1("blob <size>\0" + bytes)`), so a client or another server can compute it without asking.
- **A write states what it was based on.** The server never overwrites a version the client has not seen unless the client asks for exactly that.
- **Nothing is lost.** When a write cannot take the path it asked for, its bytes are saved next to it as a conflict copy.
- **Versioned and additive.** Routes carry the major version, responses carry the full version, and features are announced as capabilities. Collaboration adds routes and capabilities; it changes none of the file API.

## Versioning and negotiation

| Mechanism | Rule |
|---|---|
| Route prefix | `/v1`. A different major is a different prefix and a different protocol. |
| `Tolaria-Protocol-Version` response header | Sent on every response, for example `1.1`. |
| `Tolaria-Protocol-Version` request header | Optional. If present and its major is not the server's, the server answers `400 unsupported_protocol_version`. |
| Minor versions | Only add: new routes, new optional fields, new capabilities, new error codes. Clients must ignore fields and capabilities they do not know. |
| Capabilities | `GET /v1/vault` lists what this server does. Clients check a capability before using a feature. |

Capabilities:

| Capability | Meaning |
|---|---|
| `files.read`, `files.write`, `files.rename`, `files.delete` | The file routes below. |
| `files.conflict-copy` | A stale write is saved as a conflict copy instead of being rejected. |
| `search.text` | `GET /v1/search`. |
| `sync.git` | The vault is backed by a git remote; `pushed` and `POST /v1/sync` are meaningful. |
| `docs.ids` | Notes carry a stable `docId`. |
| `entries.index` | `GET /v1/entries` provides a parsed vault index (since 1.2). |
| `entries.delta` | `GET /v1/entries?since=<head>` provides incremental updates (since 1.2). |
| `changes.feed` | `GET /v1/changes` Server-Sent Events stream of vault changes (since 1.2). |
| `attachments.import` | `POST /v1/attachments/imports` downloads a public image into `attachments/` (since 1.3). |
| `files.rename.links` | `POST /v1/rename` rewrites the wikilinks to the renamed note on request (since 1.4). |
| `folders.rename` | `POST /v1/folders/rename` moves every file of a folder in one commit (since 1.7). |
| `folders.create` | `POST /v1/folders` creates an empty folder in one commit (since 1.8). |
| `folders.delete` | `POST /v1/folders/delete` deletes every file of a folder in one commit (since 1.8). |
| `collab.yjs`, `collab.awareness` | The collaboration channel is served (since 1.1). |
| `collab.tickets` | `POST /v1/collab/tickets` issues websocket tickets (since 1.1). |
| `access.tickets` | Access tickets are accepted as the bearer credential and `POST /v1/access/revocations` is served (since 1.9). |
| `access.authors` | The `author` of an access ticket is named in the commits its subject's changes cause (since 1.10). |
| `access.places` | A grant with `at` follows its note, and `POST /v1/access/places` says where notes are now (since 1.14). |
| `access.images` | A ticket for single notes opens the images that belong to them (since 1.15). |
| `history.read` | `GET /v1/history/<path>` lists a note's checkpoints and serves one checkpoint's content (since 1.11). |
| `history.restore` | `POST /v1/restore` puts a checkpoint's content back into its note as a new checkpoint (since 1.11). |
| `history.deleted` | `GET /v1/deleted` lists the notes that were deleted, and `POST /v1/restore` knows `ifAbsent` (since 1.13). |

## Authentication and transport

- Every route except `GET /healthz` requires `Authorization: Bearer <token>`. A missing or wrong token gets `401 unauthorized` with `WWW-Authenticate: Bearer`.
- The reference server reads the token from `TOLARIA_SERVER_TOKEN` and does not start without it. It speaks plain HTTP and binds `127.0.0.1`; anything else needs an explicit opt-in and a TLS-terminating proxy in front.
- One token gives full access to the one vault: it is the owner's credential. Accounts and their records are outside this protocol; since 1.9 a front end that holds the token can give other users limited access with access tickets (below).
- `GET /healthz` answers `200 {"status":"ok"}` and reveals nothing about the vault.

## Access tickets (since 1.9)

An access ticket is sent instead of the token, as `Authorization: Bearer <ticket>`. A front end that authenticates its users (the hosted service, or a self-hosted proxy) mints one per request for the user making it; the server only verifies. A server older than 1.9 answers a ticket with `401`, so a front end that sends them fails closed against it.

Format: `ta1.<payload>.<signature>`. `<payload>` is the base64url (no padding) of a JSON object, `<signature>` the base64url of HMAC-SHA256 over the text `ta1.<payload>`, keyed with HMAC-SHA256(key = the server token, message = `tolaria access ticket v1`). The prefix and `v` carry the ticket version; a new version gets a new prefix, and a server keeps accepting the versions it knows. At most 16 KiB.

```json
{ "v": 1, "sub": "u_8f3…", "grants": [{ "scope": "*", "role": "viewer" }, { "scope": "projects/alpha.md", "role": "editor" }], "iat": 1761400000000, "exp": 1761400060000 }
```

| Field | Rule |
|---|---|
| `v` | `1`. |
| `sub` | The user the ticket was minted for: 1 to 200 characters, stable. Rate limits and websocket limits count per subject. |
| `grants` | 1 to 100 `{ scope, role }`. `scope` is `*` (the whole vault) or the path of one file (the rules of "Paths"). `role` is `viewer`, `editor` or `owner`; `owner` only with scope `*`. Since 1.14 a grant can also have `at` (see "Grants that follow their note") and an `id` of at most 64 letters, digits, `-` and `_`, which the server hands back in `GET /v1/vault` and otherwise ignores. |
| `at` | Optional (since 1.14): the `at` of every note grant that has none of its own. |
| `iat`, `exp` | Milliseconds since the epoch on the minting clock. Refused once `exp` has passed, when `exp - iat` exceeds 10 minutes, or when `iat` is more than 60 s ahead of the server's clock. |
| `author` | Optional (since 1.10): `{ "name", "email" }`, who the subject is in git. `name` is 1 to 100 characters, `email` at most 254 with one `@` and no whitespace; neither has control characters, `<`, `>` or surrounding spaces. A malformed `author` spoils the ticket. |

Unknown fields are ignored, so later minor versions can add some. A ticket that fails any rule, or was issued at or before a revocation of its subject, gets `401 unauthorized`.

What a subject may do is the strongest role any of its grants gives on the path concerned:

| Request | Needs |
|---|---|
| `GET /v1/vault`, `GET /v1/changes` | Any ticket. `GET /v1/vault` has `access: { subject, grants }` (subject `null` and `owner` on `*` for the token); since 1.14 the `scope` of a grant with `at` is the path its note has now, next to the grant's `id` and, when the ticket named another path, that one as `was`. The change feed leaves out commits that touched none of the subject's paths, and the paths it may not read. |
| `GET /v1/files`, `/v1/entries` (and `?since=`), `/v1/search` | Any ticket; only readable paths are listed. The `ETag` of `/v1/entries` differs per subject and grants. |
| `GET /v1/files/<path>`, a `read` collab ticket, opening the websocket | `viewer` on the path. Anything outside every grant is answered `404 not_found`, as if it did not exist. Since 1.15 `GET /v1/files/<path>` also answers for an image that belongs to a note the subject may read (see "Images of shared notes"). |
| `PUT /v1/files/<path>`, a `write` collab ticket | `editor` on the path. |
| `DELETE /v1/files/<path>`, `POST /v1/rename`, the folder routes, `POST /v1/attachments/imports` | `editor` on `*`: only a vault editor adds, moves or deletes files. |
| `POST /v1/sync` | `editor` on any scope. |
| `POST /v1/access/revocations` | `owner` on `*`, or the token. |
| `POST /v1/access/places` | The token. A ticket of any kind gets `403 forbidden`. |

A readable path the subject may not change gets `403 forbidden`. A stale write by an editor still becomes a conflict copy next to the note, which the editor of only that note cannot read.

### Grants that follow their note (since 1.14)

A path is not a note: after a rename another note can be there. A grant on a note (a path that ends in `.md`) can therefore carry `at`, the full id of a commit in which the note was at `scope`. It then means that note, wherever it is:

- The server looks where the note is at the moment of each request, so a grant opens the note's path of now and no longer the old one, from the commit of the rename on. A write is checked again under the lock it is made with.
- While the note is deleted the grant opens nothing, whatever comes to the path. A restore of the note brings it back.
- When the server can't tell for certain what became of the note, or doesn't have the commit, the grant opens nothing. ADR 0356 has the rules by which it recognises a note.
- Open websockets and change feeds follow, too. A websocket whose document is no longer the holder's is closed with `4403`.

A grant without `at`, next to a ticket without `at`, covers the path as it stands, as before 1.14. An `at` of its own on `*` or on a file that is no note spoils the ticket, and so does the ticket's `at` next to a grant on such a file; next to `*` it means nothing. A server older than 1.14 ignores `at` and goes by the path.

```json
{ "v": 1, "sub": "u_8f3…", "grants": [{ "scope": "projects/alpha.md", "role": "editor", "id": "s_41" }], "at": "4f1c…", "iat": 1761400000000, "exp": 1761400060000 }
```

When at least one note of the ticket is not where the ticket says, or gone, the answer to an HTTP request has the header `Tolaria-Access-Moved: 1`, also when the request is refused. Whoever minted the ticket then asks `POST /v1/access/places` and mints the next ones with the answer. Nothing depends on that: the old ticket says something true for good, and the server follows the note from there.

### Images of shared notes (since 1.15)

An image in a note is a file of its own, which a grant on the note doesn't name. `GET /v1/files/attachments/<path>` therefore also answers a ticket that covers only notes, when the image belongs to one of them. The request says nothing about the note. An image belongs to a note when both hold:

- The note shows it now, saved or in the open live document.
- Somebody with the whole vault put it into the note, and it was never taken out by them since. The server reads that from the history, and from who sent which change to the live document. An address that a guest wrote opens nothing, also after somebody with the whole vault saved the note with it. ADR 0357 has the rules.

That is so for files below `attachments/` that end in `avif`, `bmp`, `gif`, `jpeg`, `jpg`, `png`, `svg`, `tif`, `tiff` or `webp`, and only for reading them. Every other file, and every image that belongs to none of the notes, is answered `404 not_found` in the same words as one that doesn't exist. The answer to such a request has the image's own `Content-Type` and `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'`, so that nothing in an SVG runs, whatever way somebody opens it. For a ticket that covers the file, and for the token, everything is as before.

### Public-link visitors (since 1.12)

A subject that starts with `link:` is an anonymous visitor of an anyone-with-the-link URL of one note (TOL-431, ADR 0327), for example `link:l_8f3…`. Every visitor of the same link shares that subject, so one revocation of the subject closes all of them. Its `grants` hold exactly one grant, on one `.md` note, as `viewer` or `editor`: a ticket that gives a `link:` subject the scope `*`, a second grant or any other file is refused with `401`. A link visitor therefore never lists the vault, never sees another note, and never adds, moves or deletes files. The front end names it in git with an `author` such as `{ "name": "Link visitor", "email": "link-visitor@users.noreply.tolaria.md" }`.

### Attribution in git (since 1.10)

The server commits every change as the vault's git identity, as before. A commit caused by a subject that is not `owner` and whose ticket has an `author` ends with a trailer paragraph naming them:

```text
Update projects/alpha.md

Co-authored-by: ana <ana@example.com>
```

This covers file writes, imports, renames, deletes and folder changes, and the writes of a live document, which name everyone with an `author` who edited it since it was last written (each address once). When the server replays unpushed commits onto a moved upstream, the replay commit keeps their trailers (since 1.14 it is a merge commit that has them as its second parent). The token, `owner` tickets and tickets without `author` add nothing: their commit messages are exactly those of 1.9.

Since 1.15 a commit that is not the owner's alone also says what those who wrote it had:

```text
Update projects/alpha.md

Co-authored-by: ana <ana@example.com>
Tolaria-Access: vault, note
Tolaria-Image: attachments/1761400000000-plan.png
```

`Tolaria-Access` is `vault` when all of them had the whole vault, the owner among them or not, `note` when all of them had single notes, and `vault, note` when both wrote before the note was saved. Only then one `Tolaria-Image` line, percent-encoded like `encodeURI` does it, names each image that somebody with the whole vault put into the note, at most 100. A ticket for single notes without an `author` gets the `Tolaria-Access` line, too. These lines decide which images belong to a shared note later, so a server that rewrites or squashes its commits has to keep them.

### `POST /v1/access/revocations`

```json
{ "subject": "u_8f3…", "grants": [{ "scope": "projects/alpha.md", "role": "viewer" }], "before": 1761400061000 }
```

`grants` is what the subject still holds (default none) and `before` a time on the minting clock (default the server's now). Since 1.14 the grants and the body can have `at` like those of a ticket, and are then compared by note. From then on the subject's tickets with `iat <= before` and the collab tickets issued for them are refused, and each of its open websockets and change feeds that `grants` no longer covers is closed (websockets with `4403`): a write socket of a subject that keeps only `viewer` closes, its read sockets stay. Answer, `200`: `{ "closed": <count> }`. The front end calls this after it removes or reduces a share, then mints new tickets from its records; a client that reconnects gets what the subject still holds.

### `POST /v1/access/places` (since 1.14)

Where shared notes are now. It is for whoever keeps the shares and holds the token; a ticket gets `403 forbidden`.

```json
{
  "notes": [
    { "path": "projects/alpha.md", "at": "4f1c…" },
    { "path": "people/ana.md", "at": "4f1c…", "goneBy": "9a07…" },
    { "path": "ideas.md" },
    { "path": "plans.md", "since": 1761400000000 }
  ]
}
```

| Field of a question | Meaning |
|---|---|
| `path` | Where the note was in the commit `at`. |
| `at` | The full id of that commit. Without it, the note that is at `path` now is meant: the question for a new share. |
| `goneBy` | With `at`: a later commit up to which the note is known to be gone, from an earlier answer. |
| `since` | Instead of `at`, for a share that never kept a commit: when it was made, in milliseconds. The note is only known if the one at `path` now was there then, and no other one was in the day before: clocks differ, and in doubt it is not known. |

The answer, `200`, has one place per question, in the same order:

```json
{
  "notes": [
    { "path": "archive/alpha.md", "at": "c20e…", "title": "Alpha" },
    { "path": "people/ana.md", "at": "77d1…", "goneBy": "c20e…" },
    { "path": "ideas.md", "at": "c20e…", "title": "Ideas" },
    { "path": "plans.md" }
  ]
}
```

- `at` without `goneBy`: the note is at `path` in that commit, with that `title`.
- `at` with `goneBy`: the note is gone. `path` and `at` name its last version, and it did not come back up to `goneBy`.
- `path` alone: the server doesn't know the note. There is none at the path, the history no longer has the commit, or the path is hidden.

An answer takes the place of the question and is itself the next question. It stays true whatever happens later, so it does no harm to ask late, twice or not at all, or to get answers in another order. When nothing has changed, the questions come back as they were, with the titles; when they name different commits, or one that is more than 200 behind, all of them get the newest one, so that a ticket needs its `at` only once.

At most 1000 notes per request; more, or a malformed field, is `400 invalid_request`. The server names only commits that the git remote has, because others could still be lost. It pushes first when it has to, and answers `503 remote_unavailable` when the remote doesn't take them.

## Limits

Since 1.6 the server limits what one account (one token) may use, so one client cannot exhaust the vault's container. Since 1.9 each subject of access tickets is an account of its own, so a shared user cannot use up the owner's budget. Front-line limits at the edge are separate and not part of this protocol.

| Limit | Default | When exceeded |
|---|---|---|
| Requests, token bucket per account | 50 per second, bursts of 500 | `429 rate_limited` with `Retry-After` (whole seconds). Every route but `GET /healthz` counts, before authentication. Every websocket upgrade counts too: an admitted one to the account, whether it came with the token or a ticket; a refused one (`401`, `404`) to the bucket an HTTP request with the same `Authorization` header would use. Beyond the budget the upgrade is refused with `429` and `Retry-After` instead. Requests and refused upgrades without the token share a bucket of their own, so they never use the account's. |
| Open websockets per account | 128 | The upgrade is refused with `429`, without `Retry-After`: a place frees when one of the account's sockets closes. |
| Open websockets per document | 32 | As above. |
| Websocket message size | the body limit, at most 16 MiB | Closed with `1009`. |
| Websocket idle timeout | 60 s | The server pings a socket every timeout; one that sent nothing since the last ping, not even a pong, is closed with `4408`. Browsers answer pings themselves, so this only closes a dead or stuck peer. |

The reference server's settings are in `apps/server/README.md`. A client should back off on `429` and on a refused or closed websocket; the collaboration provider in `packages/collab-client` reconnects with a doubling delay.

## Paths

A path is relative to the vault root, uses `/`, and is percent-encoded in URLs (`/v1/files/my%20notes/caf%C3%A9.md`). The server answers `400 invalid_path` for:

- an empty path, an absolute path, an empty segment, or a `.` or `..` segment;
- any segment starting with `.git` in any letter case (`.git/`, `.gitignore`, `.gitattributes`);
- a backslash or a control character;
- more than 1024 bytes of UTF-8.

Symbolic links in the repository are not listed and are checked out as plain files.

## Errors

Every error has the same JSON body. `code` is stable; `message` is for people.

```json
{ "error": { "code": "precondition_failed", "message": "welcome.md changed since the given revision", "details": { "current": { "path": "welcome.md", "etag": "e7b4…" } } } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `invalid_path` | The path breaks the rules above or is not valid percent-encoding. |
| 400 | `invalid_request` | A malformed body or query parameter. |
| 400 | `unsupported_protocol_version` | The client asked for another major version. |
| 401 | `unauthorized` | Missing or wrong bearer token, or an access ticket that is invalid, expired or revoked. |
| 403 | `forbidden` | The access ticket does not allow this change (since 1.9). |
| 404 | `not_found` | No such file, or no such route. |
| 405 | `method_not_allowed` | The route exists but not for this method. `Allow` lists the supported ones. |
| 409 | `destination_exists` | A rename target exists, a restore with `ifAbsent` finds something in the note's place, or the path runs through a file or names a folder. |
| 412 | `precondition_failed` | Rename or delete with an `etag` that is no longer current. `details.current` has the current one. |
| 413 | `payload_too_large` | The body exceeds the server's limit (25 MB by default). |
| 428 | `precondition_required` | A write or delete without the header that says what it was based on. |
| 429 | `rate_limited` | The account sent more requests than its limit (since 1.6). `Retry-After` and `details.retryAfterSeconds` give the seconds to wait. See "Limits". |
| 500 | `internal` | Unexpected failure. The cause is logged, not returned. |
| 426 | `upgrade_required` | A plain HTTP request to the websocket route of the collaboration channel. |
| 501 | `not_implemented` | The collaboration channel on a server that does not serve it. |
| 502 | `remote_unavailable` | A remote image import could not be downloaded: the host failed, answered an error, redirected too often or took too long (since 1.3). |
| 503 | `remote_unavailable` | `POST /v1/access/places` needs a commit that the git remote doesn't have yet, and the remote doesn't take it (since 1.14). |

A write that ends in a conflict copy is not an error body: see `PUT` below.

## Routes

### `GET /v1/vault`

```json
{
  "protocolVersion": "1.9",
  "capabilities": ["files.read", "files.write", "files.rename", "files.delete", "files.conflict-copy", "search.text", "sync.git", "docs.ids", "entries.index", "entries.delta", "changes.feed", "attachments.import", "files.rename.links", "folders.rename", "folders.create", "folders.delete", "access.tickets", "collab.yjs", "collab.awareness", "collab.tickets"],
  "vault": { "name": "my-vault", "branch": "main", "head": "eea2db93a391d110c4707fa1f6c6078c2f39c1ca" },
  "collab": { "available": true, "path": "/v1/collab/docs", "docFormat": "tolaria.blocknote/1", "blocksFragment": "blocks", "frontmatterField": "frontmatter", "metaMap": "meta" },
  "access": { "subject": null, "grants": [{ "scope": "*", "role": "owner" }] }
}
```

### `GET /v1/files[?prefix=<path prefix>]`

Lists every tracked file at the server's current commit.

```json
{
  "head": "eea2db93a391d110c4707fa1f6c6078c2f39c1ca",
  "files": [
    { "path": "projects/heron.md", "size": 106, "etag": "7b8f92b1420404a572d7da3665fe7d969127e438", "docId": "42862532-a9e7-437f-9e73-86d32c07ff56" },
    { "path": "attachments/pixel.png", "size": 70, "etag": "2f6d…" }
  ]
}
```

`docId` is present for notes (`.md`) only. The listing does not contact the git remote; call `POST /v1/sync` first to pick up pushes from other devices.

### `GET /v1/files/<path>`

Returns the bytes of the file.

| Response header | Value |
|---|---|
| `ETag` | `"<etag>"` |
| `Content-Type` | `text/markdown; charset=utf-8` for notes, `application/octet-stream` otherwise. Since 1.15 the image's own type when only a note opens it (see "Images of shared notes"). |
| `Tolaria-Doc-Id` | The note's `docId` (notes only) |

`If-None-Match: "<etag>"` gets `304` with no body when the client's copy is current.

A proxy that compresses the answer may mark the revision as weak, `W/"<etag>"` (Cloudflare does, in front of the hosted server). It is the same revision: take the `W/` and the quotes off before keeping it.

### `PUT /v1/files/<path>`

The body is the complete new content of the file, as raw bytes. Exactly one precondition is required:

| Request header | Meaning |
|---|---|
| `If-Match: "<etag>"` | "I edited this revision." The normal save. |
| `If-None-Match: *` | "I am creating this file." |
| `If-Match: *` | "Overwrite whatever is there." Explicit last-write-wins. |
| none | `428 precondition_required`. A missing header is more often a bug than a decision. |

The server decides, commits once (flushed to disk), and answers; the commit reaches the git remote in the background, a few seconds later (ADR 0309). A server started with no push debounce instead pulls before and pushes before it answers, as in ADR 0186. The response is always a write result:

```json
{ "outcome": "updated", "path": "welcome.md", "etag": "872e91ac…", "commit": "ddd19dd2…", "pushed": true, "docId": "bc1a7bc2-…" }
```

| `outcome` | Status | What happened |
|---|---|---|
| `created` | 201 | The file did not exist. |
| `updated` | 200 | The stored revision matched (or `If-Match: *`). |
| `unchanged` | 200 | The stored content is already these bytes. No commit. |
| `recreated` | 201 | The client edited a revision of a file that has since been deleted. The edit wins and the file is back. |
| `conflict` | 409 | The stored revision is not the one the client edited (or a create found the file there). The stored file is untouched; the request's bytes are saved as a conflict copy. |

On `conflict`, `path` and `etag` describe the conflict copy and `current` describes the file that kept the requested path:

```json
{
  "outcome": "conflict",
  "path": "welcome (conflict 2026-10-12 1611).md",
  "etag": "cb6f3257…",
  "commit": "e2cb1688…",
  "pushed": true,
  "docId": "91db80d4-…",
  "current": { "path": "welcome.md", "etag": "e7b4ed52…" }
}
```

- The copy is named `<name> (conflict <YYYY-MM-DD HHMM>)<ext>` in UTC, next to the original, with a counter appended (`… 1611 2`, `… 1611 3`) when the name is taken. It is an ordinary file with its own `docId`.
- `pushed: false` means the commit is safe on the server but has not reached the git remote yet. That is the normal answer when pushes run in the background; the change feed's `push-success` says when it has. A push that fails (the remote is slow, unreachable or kept winning a race) is retried on its own, with a growing delay, until it lands.
- `Server-Timing: pull;dur=…, commit;dur=…, push;dur=…` reports the three phases in milliseconds; with background pushes, `pull` and `push` are about zero.
- If another device pushes the same file before the server's commit reaches the remote, the write keeps the path it was answered with, and the pushed version is saved next to it as a conflict copy when the server integrates the remote (ADR 0310). A live document of the note names that copy in `meta.conflictCopy`; the change feed's `pull` event and a fresh listing show it too.

### `DELETE /v1/files/<path>`

Requires `If-Match: "<etag>"`; `*` is not accepted. `412 precondition_failed` when the file has changed. One commit, pushed.

```json
{ "path": "welcome.md", "commit": "…", "pushed": true, "checkpoint": "4f1c…" }
```

`checkpoint` (since 1.14) is the file's last version. For a note, `POST /v1/restore` with it brings the note back, and the grants that follow the note with it.

### `POST /v1/rename`

```json
{ "from": "people/ada.md", "to": "people/ada-lovelace.md", "ifMatch": "b5fa61f2…" }
```

`ifMatch` is optional. Missing folders of `to` are created. One commit, pushed; the note keeps its `docId`.

```json
{ "from": "people/ada.md", "path": "people/ada-lovelace.md", "etag": "b5fa61f2…", "commit": "…", "pushed": true, "docId": "ecc6f1fe-…" }
```

`404 not_found` when `from` is missing, `409 destination_exists` when `to` exists, `412 precondition_failed` when `ifMatch` is stale. The route is not `/v1/files/<path>/rename` because a vault path may itself end in `/rename`. Version 1.0 moves the file only; it does not rewrite wikilinks in other notes.

Since 1.4 the body may also carry:

| Field | Meaning |
|---|---|
| `rewriteLinks` | `true`: rewrite the wikilinks to the note in every other tracked `.md` file, in the same commit. The answer lists those files in `rewritten`. |
| `title` | The note's new title: set as its `title` property when it differs from the old title, as the desktop's title rename does. With a `title`, `to` may equal `from` (the file name already fits; only the property changes). Empty: `400 invalid_request`. |
| `oldTitle` | The title that links use, when the note's heading already changed; read from the note (H1, then `title`, then the file name) when omitted. |

```json
{ "from": "people/ada.md", "to": "people/ada-lovelace.md", "rewriteLinks": true, "title": "Ada Lovelace" }
```

```json
{ "from": "people/ada.md", "path": "people/ada-lovelace.md", "etag": "b5fa61f2…", "commit": "…", "pushed": true, "docId": "ecc6f1fe-…", "rewritten": ["projects/heron.md"] }
```

The rewrite is the desktop's (`src-tauri/src/vault/rename.rs`): links to the old title, the old path without `.md` or the old file name without `.md`, case-sensitive, become links to the new path without `.md`; an alias after `|` is kept; `[[old#heading]]` and other spellings are left alone; links in frontmatter and code are rewritten too, the renamed note's own links are not. A note open as a live document gets the same rewrite as a Yjs transaction on its `wikilink` targets and text, so edits that are not written yet are kept and its `meta.baseRevision` moves to the rewritten file. The golden cases are in `apps/server/test/fixtures/rename-golden.json` (ADR 0289).

A move to another folder is a rename whose `to` is in that folder; with `rewriteLinks` the desktop's `move_note_to_folder` rewrite applies (the same targets as above).

### `POST /v1/folders/rename` (since 1.7)

```json
{ "from": "projects", "to": "work", "rewriteLinks": true }
```

`from` and `to` are folder paths. Every tracked file under `from` moves to the same place under `to`, as one commit, pushed, with the subject `Rename folder <from> to <to>`; missing folders above `to` are created and notes keep their `docId`. With `rewriteLinks: true`, a wikilink that reaches a moved note by its path (`[[projects/alpha]]`, `[[projects/alpha|alias]]`) becomes a link to its new path (`[[work/alpha]]`) in every tracked `.md` file, the moved ones included, in the same commit. Links by title or by bare file name still resolve after the move and are left alone. Notes open as live documents follow their files and get the rewrite as a Yjs transaction, as with `POST /v1/rename`.

```json
{ "from": "projects", "path": "work", "commit": "…", "pushed": true, "moved": [ { "from": "projects/alpha.md", "to": "work/alpha.md" } ], "rewritten": ["index.md"] }
```

`rewritten` is present only with `rewriteLinks`. `404 not_found` when no tracked file is under `from`, `409 destination_exists` when something exists at `to` or a parent of `to` is a file, `400 invalid_request` when `to` is `from` or inside it. The server applies its path rules only; the reference web client also refuses a new name that Windows cannot hold (the desktop's `filename_rules.rs`) before sending anything.

### `POST /v1/folders` (since 1.8)

```json
{ "path": "projects/drafts" }
```

Creates an empty folder, as one commit, pushed, with the subject `Create folder <path>`. Git keeps no empty folder, so the folder holds an empty file named `.keep` (`projects/drafts/.keep`), which is an ordinary tracked file: it is listed, moves with a folder rename and goes with a folder delete. The desktop app hides dot files, so it shows the folder empty; the reference web client leaves dot files out of its note list too. Missing folders above `path` are created. `201`:

```json
{ "path": "projects/drafts", "commit": "…", "pushed": true }
```

`409 destination_exists` when a file or a folder already exists at `path` or a parent of `path` is a file. The server applies its path rules only; the reference web client also refuses a name that Windows cannot hold, with the desktop's `Invalid folder name`, before sending anything.

### `POST /v1/folders/delete` (since 1.8)

```json
{ "path": "projects" }
```

Deletes every tracked file under the folder, nested folders included, as one commit, pushed, with the subject `Delete folder <path>`. This is what the desktop's folder delete does after its confirmation; it takes no precondition. Files outside the folder are untouched, also those whose path only starts with the same characters (`projects-old/`). Live documents of the deleted notes are closed as for any deletion (`4410`); one with edits that were not written yet writes them back, which restores that note (see "What the server does with a document"), so nothing typed is lost.

```json
{ "path": "projects", "commit": "…", "pushed": true, "deleted": ["projects/alpha.md", "projects/deep/beta.md"] }
```

`404 not_found` when no tracked file is under `path`.

### `GET /v1/search?q=<text>[&limit=<n>]`

Case-insensitive search for the literal text `q` (1 to 200 characters, one line) in tracked text files and in file paths. `limit` defaults to 50 and is capped at 200. Up to three matching lines per file, each cut at 300 characters.

```json
{ "results": [ { "path": "projects/alpha.md", "pathMatch": false, "matches": [ { "line": 3, "text": "Links to [[welcome]] and mentions the Heron." } ] } ], "truncated": false }
```

### `POST /v1/sync`

Pulls from the git remote and pushes anything pending. Clients call it to pick up changes pushed by the desktop app.

```json
{ "head": "dede5f41…", "pulled": true, "pushed": true }
```

`pulled: false` means the remote could not be reached; the server keeps serving its copy.

### `GET /v1/changes` (Server-Sent Events)

Opens a Server-Sent Events connection that emits `ChangeEvent` messages when the vault changes. Clients subscribe to track commits, pulls, and push results in real time.

Event types:

| Type | When | Fields |
|---|---|---|
| `commit` | A change was committed (write, rename, delete) | `head` (new commit SHA), `paths` (array of affected paths) |
| `pull` | A fetch integrated remote changes and HEAD moved | `head` (new commit SHA after pull) |
| `push-success` | Pending commits were pushed to the git remote | `head` (commit SHA that was pushed) |
| `push-failed` | A push to the git remote failed | `head` (commit SHA that failed to push), `error` (error message) |

Example events:

```json
data: {"type":"commit","head":"a1b2c3d4…","paths":["welcome.md"]}

data: {"type":"pull","head":"e5f6g7h8…"}

data: {"type":"push-success","head":"a1b2c3d4…"}

data: {"type":"push-failed","head":"a1b2c3d4…","error":"push to remote failed"}
```

The connection is long-lived. The server sends events as they occur; the client should reconnect on disconnect. Authentication via `Authorization: Bearer <token>` header.

### `POST /v1/attachments/imports` (since 1.3)

Has the server download an image that a pasted page points at and store it as a new file under `attachments/`, the way the desktop app imports remote images. A browser cannot fetch most images across origins, so the web client asks the server.

```json
{ "url": "https://images.example/cat.png" }
```

The answer is the `WriteResult` of the stored file (`201`, or `409` with the conflict copy when the name was taken meanwhile). Its `path` is `attachments/<unix millis>-<name>.<ext>`: the name comes from the URL's last segment, the extension from the content type. Notes link that portable path.

The URL comes from a client, so the server refuses anything that is not a public internet host (`400 invalid_request`):

- Only `http` and `https`, with no credentials in the URL.
- Every address the host resolves to must be public unicast: loopback, private, shared, link-local (which includes the cloud metadata address `169.254.169.254`), documentation, multicast and reserved IPv4, and every IPv6 address outside global unicast (loopback, unique-local, link-local, IPv4-mapped) or in its tunnelling and documentation ranges, are refused. The connection goes to the address that was checked, so the name cannot be rebound to an internal address in between.
- Every redirect is checked the same way, at most 5 of them.
- The answer must be `200` with an `image/jpeg`, `image/png`, `image/gif`, `image/webp`, `image/bmp` or `image/tiff` content type. SVG is refused, as on desktop.
- At most 15 MB (`413 payload_too_large`) and 15 seconds in total (`502 remote_unavailable`).

Attachments are read and written through the file routes with the bearer token like every other file. The web client shows them through object URLs, because an `<img>` cannot send the token, and SVGs through `data:` URLs, because an object URL of an SVG opened by itself would run its scripts with the rights of the page. A front end that sets a policy for the page has to allow `blob:` and `data:` images in it.

### `GET /v1/history/<path>` (since 1.11)

The checkpoints of a note, newest first, at most 100. A checkpoint is a saved version of the note; on a git-backed server it is a commit that changed the note's file. Only notes (`.md`) have a history (`400 invalid_request` otherwise). The caller needs read access to the note. Somebody who holds only single notes gets the checkpoints of the note that is there now, not those of another one that had the path before (since 1.14).

```json
{
  "path": "projects/alpha.md",
  "checkpoints": [
    { "id": "4f1c…", "time": "2026-11-25T20:42:19+00:00", "author": "Ana", "message": "Update projects/alpha.md" }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | Opaque. Clients never parse it; they send it back to read or restore the checkpoint. A git-backed server uses the full commit id; another store may use anything else. |
| `time` | ISO 8601 time the checkpoint was made. |
| `author` | Who made it: the first co-author the change names (see "Attribution in git"), else the committer's name. |
| `message` | What the store says the change was. Whoever was only given single notes reads `Update <path>` for each one, because a change can have included other notes, or renamed one that this note links to (since 1.14). |

`GET /v1/history/<path>?checkpoint=<id>` answers the note's bytes at that checkpoint (`200`, `text/markdown`), `404 not_found` where the note did not exist then, and `400 invalid_request` for an id that is not one of this server's checkpoint ids.

### `POST /v1/restore` (since 1.11)

Puts a checkpoint's content back into its note. Nothing is reset: the restore is a new checkpoint on top of the history, so every later checkpoint stays listed and readable, and a note deleted since comes back. It overwrites whatever the note holds (like `If-Match: *`), which the history keeps. The caller needs write access to the note (`403 forbidden` for a viewer).

```json
{ "path": "projects/alpha.md", "checkpoint": "4f1c…", "ifAbsent": true }
```

`ifAbsent` is optional (since 1.13) and is for a note that was deleted. With it the note comes back only while nothing is at `path`; otherwise nothing is written, no conflict copy either, and the answer is `409 destination_exists`. The server looks and writes in one step, so a note that somebody creates there in the same moment is safe, too. Anything but a boolean is `400 invalid_request`.

The answer is the `WriteResult` of the note: `200` with `outcome: "updated"`, `201` with `"created"` for a note that had been deleted, and `200` with `"unchanged"` (no new checkpoint) when the note already had that content. An open collaborative document of the note takes the restored content the way it takes any commit (see "What the server does with a document").

### `GET /v1/deleted` (since 1.13)

The notes that were deleted and are not there again, newest first and in parts. `?since=<ISO 8601 time>` leaves out what was deleted before that time (`400 invalid_request` for anything that is not a time). The caller needs read access to the whole vault (`403 forbidden` for somebody who only holds single notes), because the list names notes from all of it.

```json
{
  "notes": [
    {
      "path": "projects/alpha.md",
      "title": "Alpha",
      "type": "Project",
      "deletedAt": "2026-12-28T09:12:44+00:00",
      "deletedBy": "Ana",
      "checkpoint": "4f1c…"
    }
  ],
  "next": "9a07….3"
}
```

`limit` is how many notes a part holds at most. It defaults to 100 and is capped at 500; anything that is not a positive whole number is `400 invalid_request`. `next` is where the part after this one begins: the client sends it back as `cursor`, with the same `since`, until it is `null`. It is opaque, like the `id` of a checkpoint.

- A part can hold fewer notes than `limit`, or none, although others follow, because one request looks through a limited stretch of the history (2,000 commits in this server). Only `next` says whether that was all.
- Every part is read when it is asked for. A note that was deleted more than once can be named again in a later part, by an older deletion; a client keeps the one it got first.
- A `cursor` that the history doesn't have, for example because it was replaced meanwhile, is `400 invalid_request`. The client then starts again without one.

`checkpoint` is the note's last version: `POST /v1/restore` with it, the `path` and `ifAbsent` brings the note back with its folder and content. `title` and `type` are what the vault's list showed for that version, and `deletedBy` follows the rule of a checkpoint's `author`. What the vault's owner deletes on the web names no co-author, so `deletedBy` is the server's own name in git there, `Tolaria Remote` (`SERVER_COMMITTER_NAME`), which the app shows as the owner. The server keeps no separate list: a git-backed one reads the deletions from its history, so a note deleted by the desktop app and synced is listed, too. A note that was moved, a file that is no note, and anything in a hidden folder are left out, and so is a note whose path exists again.

## How the server keeps git consistent

Every mutation runs alone: change files, commit (flushed to disk), answer. The remote is kept in step separately, one operation at a time, and never while a mutation waits (ADR 0309):

- **Push:** about 2 s after the last commit, and at most 5 s after the first commit still waiting, so a commit reaches the remote within a few seconds even while saves keep coming. A failed push is retried on its own, with a growing delay up to 30 s, until it lands; meanwhile writes go on and answer `pushed: false`.
- **Fetch:** every 30 s (`TOLARIA_VAULT_FETCH_INTERVAL_MS`), on `POST /v1/sync`, and when a push is rejected. What it brings is integrated between two mutations:
  - **Remote ahead, nothing local pending:** fast-forward.
  - **Local commits pending and the remote moved** (another device pushed first, or the server was offline): the remote's history wins. The server resets to it and re-applies its pending changes file by file in one commit. Since 1.14 that commit joins both histories: its first parent is the remote's, its second the server's own, so the commits that were pending stay in the history and a note can be followed through them. Only when the remote's history was rewritten does it have one parent, because joining would bring back what was removed there. For a file the remote also changed, the server's version keeps the path and the remote's version becomes a conflict copy, because the server has already answered that save (ADR 0310); with inline pushes (`pushDebounceMs: 0`) the remote's version keeps the path and the pending change becomes the copy. A pending deletion of such a file is dropped.
- **Push rejected:** integrate and retry, up to three times, then retry later as above.

A server started with no push debounce runs the older, inline order instead: fetch and integrate, change files, commit, push, then answer.

The server never force-pushes and never rewrites commits that reached the remote.

## Document ids

A `docId` is a random UUID the server assigns to each note. It identifies the note's collaborative document and stays with the note through renames, including renames made on the desktop and pulled in from git (detected with git's rename detection). It is server state, kept outside the repository; nothing is written into the note. A note that is deleted, or a conflict copy, gets a fresh id. If server state is lost, ids are reassigned and documents are rebuilt from the markdown files.

## The collaboration channel (since 1.1)

A note can be opened as a live document that several clients edit at once. The markdown file stays the canonical form: the document is loaded from it, written back to it, and can always be rebuilt from it.

### Document format `tolaria.blocknote/1`

One Y.Doc per note, with three shared types:

| Name | Type | Content |
|---|---|---|
| `blocks` | `Y.XmlFragment` | The note body, in the shape BlockNote's `collaboration.fragment` binds to (y-prosemirror). |
| `frontmatter` | `Y.Text` | The frontmatter block exactly as in the file, delimiters and final newline included; empty when the note has none. |
| `meta` | `Y.Map` | `format` (`tolaria.blocknote/1`); `baseRevision`, the `etag` of the file the document is in step with; `conflictCopy`, the path of the conflict copy holding a version that could not be merged with the document (since 1.5, the incoming file's version; the document kept its edits). Written by the server only: a client's change to this map is reverted. |

`Y.Text` holding raw markdown is deliberately not the body format: BlockNote's binding needs a `Y.XmlFragment`, and a text document would lose cursors and block identity. The format string leaves room for other formats.

### `POST /v1/collab/tickets`

Browsers cannot put an `Authorization` header on a websocket. A client holding the bearer token asks for a ticket and opens the websocket with it.

```json
{ "docId": "bc1a7bc2-…", "access": "write" }
```

`access` is `write` (default) or `read`. Answer, `201`:

```json
{ "ticket": "kq3…", "expiresAt": "2026-10-12T19:04:00.000Z", "path": "/v1/collab/docs/bc1a7bc2-…", "access": "write" }
```

A ticket opens one websocket, for that document only, and expires after 60 seconds. `404 not_found` for an unknown `docId`, `400 invalid_request` for another `access`, `501 not_implemented` when the channel is not served.

### `GET /v1/collab/docs/<docId>` (websocket)

Authentication, one of:

- `?ticket=<ticket>` from the route above;
- `Authorization: Bearer <token>` on the upgrade request, for clients that can send headers. It gives `write` access; an access ticket there gives `write` when it allows changing the note and `read` otherwise (since 1.9).

The upgrade is refused with `401` without valid credentials, with `404` for an unknown document and, since 1.6, with `429` beyond a limit (see "Limits"). A request without an upgrade gets `426 upgrade_required`.

Messages are binary and framed as y-websocket frames them, so stock Yjs providers can connect: a varint message type, then the payload.

| Type | Payload | Meaning |
|---|---|---|
| `0` sync | y-protocols sync message: step 1 (state vector), step 2 (missing updates) or update | Both sides send step 1 on connect and answer the other's with step 2; afterwards every change is an update. A sync message of any other subtype is ignored. |
| `1` awareness | y-protocols awareness update | Presence. Clients publish `{ "user": { "name": "…", "color": "#rrggbb" } }` and BlockNote adds the cursor. The server relays it and withdraws a client's presence when its socket closes. The web client sends caret moves at most every 100 ms and renews its state about every 1.2 s, and drops a peer not renewed for 3.5 s (ADR 0291); receivers take only a `#rrggbb` colour and the first 64 characters of a name. The server applies and relays a connection's awareness entries only for client ids that no other connection has announced and that are not the server's own; entries for other ids are dropped, so one client cannot publish or withdraw another's presence. Neither changes the wire format. Since 1.15 the ids a connection has announced also say which changes are its own: an image counts as put in by its sender only when all that comes in the message was made with these ids. So a client announces its document's client id before it sends a change, and again when the document gets another one. |
| `3` awareness query | none | The server answers with the awareness of everyone present. |

Unknown message types are ignored. A message larger than 16 MiB (or the server's lower limit) closes the connection with `1009`; so does sending more than one message's worth before the document has opened. Bytes that are not a message close it with `4400`. When the note is deleted the server closes the room with `4410`. When the access a connection was opened with is revoked, or no longer reaches the document's note (since 1.14), it is closed with `4403` (since 1.9). A connection that answers no ping for the idle timeout is closed with `4408` (since 1.6).

The server tries every change on a copy of the document before applying it. A change that would add a shared type other than the three of the format, a node type or attribute the editor schema does not have, or an unknown mark, is not applied, and the connection that sent it is closed with `4422`. A change that builds on something the server has not received yet (for example another tab's edit that has not reached the server) cannot be checked: it is not applied and the connection stays open, and the server sends that client a sync step 1 (once, until a change from that client is applied). The client's sync step 2 carries the change together with what it builds on and is checked as a whole. So content the server has not checked never enters the document, and no client is closed because of another client's change. The `meta` map is written by the server only; a client's change to it is reverted.

A `read` session receives everything and may publish awareness; sync step 2 and update messages from it are dropped.

### What the server does with a document

- **Open.** The document is loaded from its stored snapshot when there is one, otherwise built from the markdown file. A snapshot whose `baseRevision` is not the file's current `etag` is reconciled with the file first.
- **Flush.** An edited document is written to its file, as one commit through the same write path as `PUT`, 5 seconds after the last edit or 60 seconds after the first unwritten one, when the last client has left, and when the server stops. Lines that were not edited keep the bytes they have in the file. A result identical to the file makes no commit. After a flush the server sets `meta.baseRevision`.
- **Reconcile.** When the file changes underneath a live document (a commit pulled from the git remote): a document without unwritten edits takes the file's content; edits on different lines are merged three ways, as one server transaction that every client receives; edits on the same lines are forked. Since 1.5 a fork keeps the document: the people typing in it lose nothing under their cursor. The document is rebased on the incoming file and written over it, the incoming version is committed next to it as a conflict copy, and `meta.conflictCopy` names that copy. (Up to 1.4 the file kept its path and the document's version became the copy.)
- **Rename and delete underneath.** A rename pulled from git moves the open document with the note: it keeps its `docId` and its unwritten edits, and the next flush writes to the new path. A deletion closes the room with `4410`; unwritten edits are written back to the deleted path first, which restores the note with them.
- **Persist.** Snapshots are kept by `docId` in the server's blob store. They exist so that a reconnecting client and the server share one Yjs history; the markdown file remains what the document is rebuilt from.

Measured cadence and the reasons are in `docs/web/s4-spike-report.md`.

## Differences from the surface sketched in S1

`docs/web/s1-tauri-inventory.md` listed the server surface before this spike. What differs, and why:

| S1 sketch | This version | Reason |
|---|---|---|
| `PUT` with no precondition is last-write-wins | `428`; `If-Match: *` asks for last-write-wins | An absent header should not silently overwrite. |
| A stale `PUT` is rejected, conflict copy on request | Always a conflict copy, answered with `409` | The save is never lost, also when the client goes away. |
| `POST /v1/files/{path}/rename`, rewrites wikilinks | `POST /v1/rename`, rewrites wikilinks on request since 1.4 | Unambiguous paths; protocol 1.0 to 1.3 clients keep a move that only moves. |
| `GET /v1/entries`, `GET /v1/changes`, attachments routes | Not in 1.1 | Additive; listed as next steps in the spike reports. Attachments already work as plain files through `/v1/files`. |
| Collab tickets | `POST /v1/collab/tickets`, since 1.1 | As sketched. |

# Account, vault and sharing API of the hosted front

What the web app needs from the hosted front (the Worker of `tolaria-cloud`) besides the vault protocol: who is logged in, the names of people and vaults, the subscription's state, sharing, invitations and public links, and the addresses of the pages around the app. The app calls these routes from `src/lib/account/` and `src/lib/sharing/`; `apps/web/tests/shareFront.ts` is the stand-in the browser tests use. A server without them (a self-hosted `apps/server`) works as before, without an account menu, sharing or subscription notices.

## General

- Every route is on the page's own origin and authenticated by the session cookie.
- Bodies and answers are JSON, with `cache-control: no-store`. Times are milliseconds since 1970. Amounts are in the currency's smallest unit.
- A state-changing call with an `Origin` header of another site is refused with 403 `forbidden`.
- Every non-2xx answer is `{ "error": { "code": "<code>", "message": "<text for logs>" } }`. The app has its own words for each code and never shows `message`.
- **401 `unauthorized` means there is no valid session**, on `/v1`, `/vaults/<id>/v1` and `/api` alike. It never means that access was taken away: that is 403 or 404. Nothing under `/links/<token>/` answers 401.
- **503 `no_vault_configured` on `/v1` means that the person has no vault of their own.** The app then asks `GET /api/account`, because an open page may show a vault that has just been deleted.
- The app's HTML sets `window.TOLARIA_HOSTED = true` next to `TOLARIA_REMOTE_URL`, so the app knows before its first paint that these routes exist.

### Whose data is on this device

`tolaria_account` is a cookie the page can read. It is not a credential. It holds the user's id from the moment a session starts, and `none` after logging out and after deleting the account. It stays when a session merely expires. `GET /api/account` sets it when it is missing or names someone else.

Somebody can also log a browser out from another one (TOL-677). That browser isn't there to be told, so **every 401 for a session that was ended this way, or whose account was deleted, sets the cookie to `none`**. A session that expired, or that a new passphrase ended, keeps its cookie: whoever logs in again still has what they hadn't sent.

Everything the app stores on the device (note list, cached notes, unsent changes, what it remembers in the browser) is kept under the account the page was loaded with, and read only for that account. With another id in the cookie, the first person's list, cached notes and remembered settings are deleted; their unsent changes stay under their own account until they log in again. With `none`, everything of the person who logged out is deleted, unsent changes included; an open page does that before it goes to `/login`. No cookie: nothing happens.

The person's own vault is stored under the account, too, so the app also notes the vault's id ([ADR 0359](../adr/0359-what-a-browser-keeps-goes-with-the-vault.md)). When `GET /api/account` names another vault or none, it deletes everything it keeps of the old one, unsent changes included. **So the id of a vault must never change while the vault exists, and a new vault must never get the id of an earlier one.**

Requests to `/v1` and `/vaults/<id>/v1` name that account: `Authorization: Bearer <TOLARIA_REMOTE_TOKEN>:<user id>`. When the session belongs to somebody else, the answer is 401, as if there were none. Without a name in it the session alone decides.

## `GET /api/account`

```json
{
  "user": { "id": "u_1", "name": "Nora Lind", "email": "nora@example.com", "github": "noralind" },
  "vault": { "id": "v_1", "name": "Nora’s vault", "kind": "cloud", "historyMonths": 12 },
  "billing": {
    "status": "trialing", "plan": "cloud", "interval": "year", "seats": 2,
    "trialEnd": 1799452800000, "renewsAt": null, "cancelAtPeriodEnd": false,
    "nextCharge": { "amount": 19200, "currency": "usd" },
    "nextPaymentAttempt": null,
    "readOnly": false, "endedAt": null, "deleteAfter": null
  },
  "shared": 3
}
```

- `user.name`, `user.email` and `user.github` may each be `null`. The app shows the first one that is set.
- `vault` is the vault this person owns, or `null`. By its `id` the app knows whether it is still the one it keeps things of. `kind` is `cloud` or `github`. `historyMonths` is how far back deleted notes and versions can be restored; `null` means without a limit.
- `billing` is `null` for a person who never had a subscription. `status` is `trialing`, `active`, `past_due` or `ended`. `nextCharge` is the plan's price for all seats before tax, or `null` when nothing will be charged. `nextPaymentAttempt` is set while `past_due`, when the date is known. `readOnly` says whether the person's own vault can be edited; the app relies on it and not on `status`.
- `shared` is how many notes and vaults others share with this person.
- `user: null` (with `vault`, `billing` `null` and `shared` 0) is for someone let in by the deployment's own access gate without a Tolaria session.
- 401 without either.

## `PATCH /api/account`

`{ "name": "Nora Lind" }` → `{ "user": { … } }`. The name is trimmed, 1 to 80 characters, without control characters; otherwise 400 `invalid_request`.

## `GET /api/vaults/<id>`

For anyone with access to the vault or to a note in it:

```json
{
  "vault": { "id": "v_1", "name": "Nora’s vault" },
  "owner": { "userId": "u_1", "name": "Nora Lind", "email": "nora@example.com", "github": "noralind" },
  "access": { "kind": "guest", "role": "editor" },
  "readOnly": null,
  "historyMonths": 12
}
```

`access.kind` is `owner`, `member` (the whole vault) or `guest` (single notes). `access.role` is `editor` or `viewer`, the strongest one the person holds in this vault; what each note allows comes from the grants in `GET /v1/vault`. `readOnly` is `{ "since": …, "until": … }` when the owner's subscription ended; `until` is when the vault is deleted. 404 `not_found` without access, also for a vault that does not exist.

## `PATCH /api/vaults/<id>`

`{ "name": "Workshop" }` → `{ "vault": { "id": "v_1", "name": "Workshop" } }`. Owner only, 404 otherwise. Same rules as for a person's name. Everyone who can open the vault sees the name.

## `GET /api/vaults/export/zip`

The caller's own vault as a `.zip` attachment, also while it is read-only. The app links to it.

## Sharing

Two kinds of people and one kind of link, as in [ADR 0327](../adr/0327-members-guests-and-public-link-visitors.md): a *member* has the whole vault and takes a paid seat, a *guest* has single notes and is free up to five per seat, and visitors of a public link are neither.

**Someone with an account gets a single note at once. Everything else is an invitation**: a person without an account, and the whole vault for anybody, because accepting it adds a paid seat.

`title` is the note's title when it is shared, at most 200 characters. It appears in emails and lists. Without one the file name is used.

**What is shared is the note, not its path** ([ADR 0356](../adr/0356-shares-name-a-note-by-path-and-commit.md)). When the note is renamed or moved, or its folder is, its shares, links and open invitations go with it: `scope` and `title` are what it has now, and the link keeps its address. While the note is deleted they are in no list and open nothing; when it is restored they are back. Another note that comes to the old path is shared with nobody. With a vault server older than protocol 1.14 all of this goes by the path.

**The images of a shared note come with it** ([ADR 0357](../adr/0357-images-of-shared-notes-by-who-put-them-in.md)), for guests and for visitors of its link, as long as the note is shared or the link is on. Which images those are only the vault's server knows, so the front passes every `GET /v1/files/attachments/<image>` of theirs on to it and refuses all other files of the vault itself. With a vault server older than protocol 1.15 the server refuses them, and the page shows a panel in their place. The front's `Content-Security-Policy` for the app's page allows images from `blob:` and `data:`, which is how the app shows the files of a vault.

Only the vault's owner can use these routes, except `GET /api/shares/incoming` and leaving a share.

### `GET /api/shares[?vaultId=<id>]`

```json
{
  "vaultId": "v_1",
  "shares": [{
    "id": "s_1", "vaultId": "v_1", "scope": "workshops/plan.md", "title": "Workshop plan", "role": "editor",
    "grantee": { "userId": "u_2", "name": "Ana Cruz", "email": "ana@example.com", "github": null },
    "createdAt": 1798243200000, "updatedAt": 1798243200000
  }],
  "invitations": [{
    "id": "i_1", "vaultId": "v_1", "scope": "workshops/plan.md", "title": "Workshop plan", "role": "viewer",
    "email": "dan@example.com", "github": null,
    "url": "https://app.example.com/invites/<token>",
    "createdAt": 1798243200000, "sentAt": 1798243200000, "expiresAt": 1799452800000
  }],
  "links": [{
    "id": "l_1", "vaultId": "v_1", "scope": "workshops/plan.md", "title": "Workshop plan", "role": "viewer",
    "url": "https://app.example.com/links/<token>/?note=workshops%2Fplan.md",
    "createdAt": 1798243200000, "updatedAt": 1798243200000
  }],
  "seats": { "paidSeats": 2, "guestsPerSeat": 5, "guests": 3 }
}
```

- `scope` is the path the note has now, or `*` for the whole vault. The front asks the vault first where the notes are. When it doesn't answer within a few seconds, the list says where they were last.
- An invitation has either `email` or `github`. It is listed until it is accepted or canceled, also after `expiresAt`, so it can be sent again.
- `invitations[].url` is for sending by hand. It names the invitation but does not prove who opens it: whoever does has to log in as the invited person. The link in the email is a different one, which does prove the address. No API answer contains it.
- `seats.guests` counts guests and people with an open invitation to single notes, each person once.
- Without a vault: `{ "vaultId": null, "shares": [], "invitations": [], "links": [], "seats": null }`.

### `POST /api/shares`

```json
{ "email": "dan@example.com", "role": "editor", "path": "workshops/plan.md", "title": "Workshop plan" }
```

Exactly one of `email`, `github` or `userId`. `role` is `editor` or `viewer`. Without `path` it is the whole vault. `vaultId` is optional.

| Situation | Answer |
|---|---|
| Single note, the person has an account | 201 `{ "share": …, "sent": true }`; they get an email with a link to the note |
| The person already has this share | 200 `{ "share": … }` with the new role; no email |
| No account yet, or the whole vault | 201 `{ "invitation": …, "sent": true }` |
| An invitation for the same person and scope is open | 200 `{ "invitation": …, "sent": true }`; the role is updated, it runs for another 14 days and is sent again |
| Invited by GitHub username | `"sent": false`: there is no address to write to, so the owner sends the link |

`sent` is also `false` when the email could not be handed over, and for addresses in domains reserved for testing (`.invalid`, `.test`, `.example`, `.localhost`, `example.com`, `example.org`, `example.net`), which never get an email. The share or invitation exists either way.

An invitation to the whole vault that would need another paid seat first answers **402 `seat_confirmation_required`** and creates nothing:

```json
{
  "error": { "code": "seat_confirmation_required", "message": "…" },
  "seat": {
    "seats": 3, "paidSeats": 2,
    "amount": 28800, "currentAmount": 19200,
    "amountDue": 0, "amountAtTrialEnd": 28800,
    "currency": "usd", "plan": "cloud", "interval": "year", "trialEnd": 1799452800000
  }
}
```

`amount` and `currentAmount` are what the plan costs per `interval` with and without the new seat. `amountDue` is what is charged when the invitation is accepted, `0` during a trial; `amountAtTrialEnd` and `trialEnd` are `null` outside one. The same call with `"confirmSeat": true` sends the invitation. **The seat is added and charged when the person accepts**, not before. Open invitations to the whole vault count as taken seats when the front decides whether to ask.

Other refusals:

| Code | Status | When |
|---|---|---|
| `invalid_request` | 400 | Malformed address, role or path; more than one person |
| `own_account` | 400 | The owner's own address |
| `not_found` | 404 | Not the caller's vault |
| `note_not_found` | 404 | The vault has no note at `path`, for example because it isn't saved yet |
| `subscription_ended` | 402 | The vault is read-only |
| `seat_required` | 402 | The whole vault, for an account that has no subscription to add a seat to |
| `guest_limit` | 402 | More guests than five per seat |
| `share_limit` | 409 | This person holds the most shares one vault allows |
| `rate_limited` | 429 | Too many invitations or emails, from this owner or to this address |
| `billing_error` | 502 | Stripe did not answer |
| `billing_unavailable` | 503 | Billing is not set up |
| `vault_unreachable` | 503 | The vault can't say which note is at `path` right now. Nothing was changed |

To take editing away works even when the vault can't be reached.

### `DELETE /api/shares/<id>`

The owner takes access away, or the person leaves the share. It works without the vault, too. 200 `{ "revoked": true }`. Open connections that are no longer covered close at once.

### `PATCH /api/shares/invitations/<id>`

`{ "role": "viewer" }` → `{ "invitation": … }`.

### `POST /api/shares/invitations/<id>/send`

Sends the email again and starts another 14 days: `{ "invitation": …, "sent": true }`. 503 `vault_unreachable` when the front doesn't know yet which note the invitation is about (one from before TOL-658) and the vault can't say.

### `DELETE /api/shares/invitations/<id>`

Cancels it: 200 `{ "revoked": true }`. Both of its links stop working.

### `GET /api/shares/incoming`

What others share with this person:

```json
{
  "shares": [{
    "id": "s_1", "vaultId": "v_1", "scope": "workshops/plan.md", "title": "Workshop plan", "role": "editor",
    "owner": { "userId": "u_1", "name": "Nora Lind", "email": "nora@example.com", "github": "noralind" },
    "vault": { "name": "Nora’s vault" },
    "base": "/vaults/v_1", "createdAt": 1798243200000
  }]
}
```

`base` is where the vault is served: its page is `<base>/` and its protocol `<base>/v1/…`. For a single note the page is `<base>/?note=<path>`. Notes that were renamed or deleted meanwhile are listed as for the owner.

### `POST /api/links`

`{ "path": "workshops/plan.md", "title": "Workshop plan", "role": "viewer" }` turns the note's link on, or changes what it allows: 201 or 200 `{ "link": … }`. `role` is `viewer` or `editor`. The app does not offer `commenter` until notes have comments. A note keeps the same address while its link is on, whatever it is called. 404 `note_not_found` and 503 `vault_unreachable` as for a share.

### `DELETE /api/links/<id>`

Turns the link off: 200 `{ "revoked": true }`. Visitors with the note open lose it at once.

### `GET /links/<token>/about`

Who shared this note, for the public page. No account needed:

```json
{ "path": "workshops/plan.md", "title": "Workshop plan", "role": "viewer", "owner": { "name": "Nora Lind" }, "readOnly": false }
```

`owner.name` is `null` when the owner has not set a name; never an email address or a username. `path` and `title` are what the note has now. 404 `link_off` when the link is off or was never valid, and while the note is deleted.

## Pages

| Address | Served by | Who can open it |
|---|---|---|
| `/` | app | People with a vault. Others are sent to `/shared` when something is shared with them, else to `/onboarding` |
| `/shared` | app | Anyone logged in: everything others share with them |
| `/vaults/<id>/` | app | People with access. Others get the front's "You can’t open this note" page, also when `note` is not covered by what they have. When `note` is a path the shared note had before, the browser is sent on to the one it has now |
| `/links/<token>/` | app | Anyone while the link is on; otherwise the front's "This link doesn’t work" page. It opens its one note whatever `note` says |
| `/login`, `/signup`, `/auth/…`, `/reset-passphrase` | front | Anyone |
| `/invites/<token>` | front | Anyone with an invitation |
| `/account`, `/billing`, `/onboarding` | front | Anyone logged in |

Built files (`/assets/…`, icons, the manifest, the service worker) and `/index.html`, the app's page without any redirect, are served without an account. The service worker keeps `/index.html` for `/`. So `/` opens from the device on later visits, and the app itself has to send people on when `GET /api/account` says they have no vault or no session.

### Logging in and coming back

- A page that needs an account sends a logged-out browser to `/login?next=<address>`. After logging in, by whatever way, the browser goes to `next`. The front only accepts an address on its own origin.
- **In a second tab.** When a session ends while the app is open, the app keeps the page and opens `/login?next=/auth/done` in a new tab. `/auth/done` posts `{ "type": "logged-in", "userId": "<id>" }` on `BroadcastChannel("tolaria-session")` and offers to close itself. The app also checks `GET /api/account` when it gets the focus back.
- **Someone else logged in:** the app loads again from the start instead of continuing. The first person's unsent changes wait under their own account and are never sent as anybody else.
- After an invitation is accepted, the browser goes to `/vaults/<id>/?note=<path>&welcome=1`, or without `note` for the whole vault. The app removes `welcome` from the address and says hello.

### Logging out

`POST /auth/signout` ends the session. It answers with a redirect to `/login`. The app then deletes what it stored on the device. When the form is sent from one of the front's own pages, the service worker does that: it passes `POST /auth/signout` and `POST /account/delete` on unchanged, asks `GET /api/account` before and after whose session it is, and deletes that person's data once nobody is logged in.

### Deleting the vault

`POST /account/vault/delete` is a form on the front's account page. It answers with a redirect to `/account?vault=deleted` once the vault is gone. The service worker passes it on unchanged, asks `GET /api/account` before and after which vault the person has, and deletes the note list, the opened notes and the unsent changes of the one that is gone. It can't reach `localStorage`, so the page at `/account?vault=deleted` removes two keys there: `tolaria:device-owner` and `tolaria:hosted-account`. With no owner's name, the app's next start deletes the settings of the old vault before it reads any. When scripts are off there, the app finds out from `GET /api/account`, clears up by itself and loads once more.

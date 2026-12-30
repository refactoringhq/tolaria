import { createHmac } from "node:crypto";
import {
	createServer,
	type IncomingMessage,
	request as httpRequest,
	type Server,
	type ServerResponse,
} from "node:http";
import { connect, type Socket } from "node:net";
import { AccountDesk, OWNER_NAME } from "./shareFrontAccounts";
import { type FrontAnswer, page, redirect, withPagePolicy } from "./shareFrontAnswers";
import { type Contact, InvitationDesk, type Offer, SeatPlan } from "./shareFrontInvitations";
import {
	asksTheServer,
	isWithinReach,
	type LinkAddress,
	linkAddressOf,
	linkAnswer,
	pageWithoutVault,
	type VaultRequest,
} from "./shareFrontPages";
import { type AboutNote, isNew, type NoteGrant, UNTOLD, VaultServer } from "./shareFrontPlaces";
import {
	isLinkRole,
	LINK_AUTHOR,
	LinkBook,
	type LinkChoice,
	type LinkRecord,
	linkGrants,
	linkSubject,
} from "./shareFrontPlans";
import { SessionDesk } from "./shareFrontSessions";
import { ShareBook, type ShareRecord } from "./shareFrontShares";
import { SubscriptionDesk, type SubscriptionState } from "./shareFrontSubscription";

/**
 * A stand-in for the hosted front end of Tolaria Web in the browser specs (TOL-237). The real
 * one (the private Worker of tolaria-cloud) keeps accounts and share records and mints access
 * tickets; this one does the same in memory, from the open protocol's text (protocol 1.9,
 * "Access tickets"), so the shell's sharing UI runs against the real Tolaria server. Since TOL-658
 * whatever is shared goes with its note when that is renamed, moved, deleted or restored
 * (shareFrontPlaces.ts):
 *
 * - `/api/shares*` and `/api/links*`: the share API's routes and answers, for fixed users told
 *   apart by a cookie (`tolaria-e2e-user`), like the Worker's session. Since TOL-431 also the
 *   public links of notes (shareFrontPlans.ts), the paid seats and the guests they allow, and since
 *   TOL-638 the invitations (shareFrontInvitations.ts).
 * - `/invites/<id>`: the link of an invitation. Whoever it is for joins at once and comes to what
 *   they were invited to; the hosted front has a page with a button in between.
 * - `/links/<token>/`: a public link. The address alone makes whoever holds it `link:<id>` on
 *   that note only, with or without an account (TOL-637, shareFrontPages.ts).
 * - `/vaults/<vaultId>/v1/*`: the owner's vault for whoever it is shared with, through an
 *   access ticket minted per request; collab ticket paths keep the prefix. People with single
 *   notes are refused everything that is not about one of them.
 * - `/v1/*`: the owner's own vault with the server token; a user without a vault gets 503. Since
 *   TOL-676 the owner can be without one, too, or start another.
 * - `/api/account`, `/api/vaults/*`, `/auth/signout` and the front's own pages: since TOL-634,
 *   see shareFrontAccounts.ts.
 * - The subscription behind the vault, and what is left once it has ended: since TOL-640, see
 *   shareFrontSubscription.ts.
 * - `/login`, `/auth/…` and whose session still counts: since TOL-639, see shareFrontSessions.ts.
 *   `/` stays the app for someone without a session, because the hosted front is not asked for it
 *   again once the app is on the device: the app has to lead to the log-in page by itself.
 * - Everything else: the preview server's static shell.
 *
 * It only ever connects to the two loopback servers of the run.
 */

const LOOPBACK = "127.0.0.1";
/** The only hosts this front forwards to: the run's own servers on loopback. */
const LOOPBACK_HOSTS = new Set([LOOPBACK]);
export const USER_COOKIE = "tolaria-e2e-user";
export const VAULT_ID = "v_e2e";
const TICKET_LIFETIME_MS = 60_000;
const MOVED_HEADER = "tolaria-access-moved";
const SHARED_PATH = /^\/vaults\/([A-Za-z0-9_-]+)(\/v1(?:[/?].*)?)$/u;
/** A shared vault's server path without the prefix it is served under. */
const BELOW_PREFIX = /^\/(?:vaults|links)\/[^/]+(\/v1\/.*)$/u;
/** What names shared notes: the front's lists and its pages, but not what the app loads from the server. */
const NAMES_NOTES = /^\/(?:(?:api|invites)\/.*|(?:(?:links|vaults)\/[^/]+\/(?:about)?)?(?:\?.*)?)$/u;

export interface FrontUser {
	userId: string;
	email: string;
	github: string;
}

export const OWNER: FrontUser = {
	userId: "u_owner",
	email: "owner@example.com",
	github: "owner-e2e",
};
export const GRANTEE: FrontUser = {
	userId: "u_ana",
	email: "ana@example.com",
	github: "ana-e2e",
};
/** Accounts that exist only to fill the guest places of TOL-431's cap. */
export const GUEST_USERS: FrontUser[] = [1, 2, 3, 4, 5, 6].map((index) => ({
	userId: `u_guest${index}`,
	email: `guest${index}@example.com`,
	github: `guest${index}-e2e`,
}));
const USERS = [OWNER, GRANTEE, ...GUEST_USERS];

type Role = "editor" | "viewer";

type Grant = NoteGrant<Role>;

interface Upstream {
	host: string;
	port: number;
}

interface Forward {
	upstream: Upstream;
	path: string;
	authorization: string | null;
	/** `/vaults/<id>` when collab ticket paths need the prefix back. */
	prefix: string;
}

function upstreamOf(url: string): Upstream {
	const { hostname, port } = new URL(url);
	if (!LOOPBACK_HOSTS.has(hostname))
		throw new Error(`the share front only forwards to loopback, not ${hostname}`);
	return { host: hostname, port: Number(port) };
}

/** `path` is `route`, or something under it (a sub-path or a query). */
/** "GET /api/shares" */
function routeOf(req: IncomingMessage): string {
	const path = req.url ?? "/";
	return `${req.method ?? "GET"} ${path.split("?")[0] ?? path}`;
}

function isUnder(path: string, route: string): boolean {
	return path === route || path.startsWith(`${route}/`) || path.startsWith(`${route}?`);
}

interface Refusal {
	status: number;
	code: string;
}

const NO_VAULT: Refusal = { status: 503, code: "no_vault_configured" };
const UNAUTHORIZED: Refusal = { status: 401, code: "unauthorized" };
const NOT_FOUND: Refusal = { status: 404, code: "not_found" };
const FORBIDDEN: Refusal = { status: 403, code: "forbidden" };
const INVALID_REQUEST: Refusal = { status: 400, code: "invalid_request" };
const NOTE_NOT_FOUND: Refusal = { status: 404, code: "note_not_found" };

function base64url(text: string | Buffer): string {
	return Buffer.from(text).toString("base64url");
}

/** An access ticket as the protocol defines it: `ta1.<payload>.<HMAC>`, keyed from the token. */
interface TicketClaims {
	sub: string;
	grants: NoteGrant[];
	author?: { name: string; email: string };
}

/** The name a member's changes carry: their GitHub login, as the real front end sends it. */
function authorOf({ github }: FrontUser): TicketClaims["author"] {
	return { name: github, email: `${github}@users.noreply.github.com` };
}

function mintTicket(token: string, { sub, grants, author }: TicketClaims): string {
	const key = createHmac("sha256", token)
		.update("tolaria access ticket v1")
		.digest();
	const iat = Date.now();
	const payload = { v: 1, sub, grants, iat, exp: iat + TICKET_LIFETIME_MS, ...(author ? { author } : {}) };
	const signed = `ta1.${base64url(JSON.stringify(payload))}`;
	return `${signed}.${base64url(createHmac("sha256", key).update(signed).digest())}`;
}

function person(userId: string) {
	const user = USERS.find((candidate) => candidate.userId === userId);
	const name = user === OWNER ? OWNER_NAME : null;
	return { userId, name, email: user?.email ?? null, github: user?.github ?? null };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
	res.writeHead(status, {
		"content-type": "application/json",
		"cache-control": "no-store",
	});
	res.end(JSON.stringify(body));
}

function sendAnswer(res: ServerResponse, { status, headers, body }: FrontAnswer): void {
	res.writeHead(status, headers);
	res.end(body);
}

function sendError(res: ServerResponse, { status, code }: Refusal): void {
	sendJson(res, status, { error: { code, message: code } });
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	try {
		return JSON.parse(Buffer.concat(chunks).toString() || "{}");
	} catch {
		return {};
	}
}

function findInvitee(body: Record<string, unknown>): FrontUser | null {
	return (
		USERS.find(
			(user) =>
				user.email === body.email ||
				user.github === body.github ||
				user.userId === body.userId,
		) ?? null
	);
}

const PATH_SEGMENT = /^[^/\\?#\p{Cc}]+$/u;

/** A vault-relative `.md` path: no empty, `.` or `..` segment, no query, fragment or control character. */
function isNotePath(path: unknown): path is string {
	if (typeof path !== "string" || !path.endsWith(".md")) return false;
	return path.split("/").every((part) => PATH_SEGMENT.test(part) && part !== "." && part !== "..");
}

/** The note's title as the app sends it, else its file name. */
function titleOf(body: Record<string, unknown>, path: string): string {
	const { title } = body;
	return typeof title === "string" && title !== "" ? title : path.replace(/^.*\/|\.md$/gu, "");
}

function isRole(value: unknown): value is Role {
	return value === "editor" || value === "viewer";
}

/** What a body offers, or null when its role or path is not one the API takes. */
function offerOf(body: Record<string, unknown>): Offer | null {
	const { path, role } = body;
	if (!isRole(role)) return null;
	if (path !== undefined && !isNotePath(path)) return null;
	return { scope: path ?? "*", title: titleOf(body, path ?? ""), role };
}

/** Whom a body invites: exactly one of an email address and a GitHub username. */
function contactOf({ email = null, github = null }: Record<string, unknown>): Contact | null {
	if (typeof email === "string" && github === null) return { email, github };
	return email === null && typeof github === "string" ? { email, github } : null;
}

/** One key per person, however they were named: their account's id, else the address. */
function personOf({ email, github }: Contact): string {
	return findInvitee({ email, github })?.userId ?? email ?? `@${github}`;
}

/** What a note's link should allow, or null when the body names no note or role. */
function linkChoiceOf(body: Record<string, unknown>): LinkChoice | null {
	const { path, role } = body;
	return isNotePath(path) && isLinkRole(role) ? { scope: path, title: titleOf(body, path), role } : null;
}

/** The vault's owner, or the person the share is for. */
function mayRemove(user: FrontUser, share: ShareRecord): boolean {
	return user === OWNER || share.granteeUserId === user.userId;
}

export interface ShareFrontOptions {
	/** The preview server with the static shell. */
	previewUrl: string;
	/** The Tolaria server of the run, and its token. */
	remoteUrl: string;
	token: string;
}

export class ShareFront {
	private server: Server | null = null;
	private readonly shares = new ShareBook();
	private readonly seats = new SeatPlan();
	private readonly invitations = new InvitationDesk({
		vaultId: VAULT_ID,
		origin: () => this.origin,
		seats: this.seats,
		sharedWith: () => this.shares.holders(),
		personOf,
	});
	private readonly links = new LinkBook();
	private readonly subscription = new SubscriptionDesk(() => this.origin);
	private readonly accounts = new AccountDesk({
		owner: OWNER,
		vaultId: VAULT_ID,
		sessionCookie: USER_COOKIE,
		subscription: this.subscription,
	});
	private readonly sessions = new SessionDesk({ people: USERS, sessionCookie: USER_COOKIE });
	private readonly liveSockets = new Set<Socket>();
	private reachable = true;
	/** Collab ticket requests per user, so a test can tell a reconnect loop from a stop. */
	readonly ticketRequests = new Map<string, number>();
	origin = "";
	private readonly vault: VaultServer;

	constructor(private readonly options: ShareFrontOptions) {
		this.vault = new VaultServer({ ...upstreamOf(options.remoteUrl), token: options.token });
	}

	async start(): Promise<void> {
		const server = createServer((req, res) => {
			if (!this.reachable) return void req.socket.destroy();
			this.handle(req, res).catch(() => sendError(res, { status: 502, code: "front_failed" }));
		});
		server.on("upgrade", (req, socket, head) => {
			if (!this.reachable) return void socket.destroy();
			this.keepTrackOf(socket as Socket);
			this.upgrade(req, socket as Socket, head);
		});
		await new Promise<void>((resolve) => server.listen(0, LOOPBACK, resolve));
		const address = server.address();
		if (address === null || typeof address === "string")
			throw new Error("the share front has no port");
		this.server = server;
		this.origin = `http://${LOOPBACK}:${address.port}`;
	}

	async stop(): Promise<void> {
		const server = this.server;
		this.server = null;
		if (!server) return;
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}

	/**
	 * Cuts every connection and refuses new ones until `reconnect`, in every browser: Playwright's
	 * `setOffline` leaves an open websocket alone.
	 */
	disconnect(): void {
		this.reachable = false;
		this.server?.closeAllConnections();
		this.dropLiveConnections();
	}

	reconnect(): void {
		this.reachable = true;
	}

	/** Cuts the live connections of all open notes. The front stays within reach. */
	dropLiveConnections(): void {
		for (const socket of this.liveSockets) socket.destroy();
	}

	/** Someone's session runs out, as after its last day. Their open pages aren't told. */
	endSession(user: FrontUser): void {
		this.sessions.end(user);
	}

	/** Someone logs their browser out from another one. The next answer it gets says so. */
	logOutFromElsewhere(user: FrontUser): void {
		this.sessions.endFromElsewhere(user);
	}

	/** From now on nothing is answered without the gate's cookie, as behind Cloudflare Access. */
	putGateInFront(): void {
		this.sessions.guarded = true;
	}

	private keepTrackOf(socket: Socket): void {
		this.liveSockets.add(socket);
		socket.once("close", () => this.liveSockets.delete(socket));
	}

	/** Revokes every share, as the owner would one by one. */
	async reset(): Promise<void> {
		this.reconnect();
		for (const share of this.shares.all()) await this.revoke(share);
		for (const link of this.links.all()) await this.revokeLink(link);
		this.invitations.clear();
		this.seats.paidSeats = 1;
		this.subscription.set("trial");
		this.accounts.reset();
		this.sessions.reset();
		this.ticketRequests.clear();
	}

	/**
	 * How the owner's subscription is doing from now on. Open pages aren't told, as by the hosted
	 * front: they notice when they ask or connect again.
	 */
	setSubscription(state: SubscriptionState): void {
		this.subscription.set(state);
	}

	/**
	 * From now on the owner has another vault, or none, as after deleting theirs in another browser.
	 * Open pages aren't told. Whatever it is called, its notes are those of the run's server.
	 */
	setOwnVault(id: string | null): void {
		this.accounts.ownVaultId = id;
	}

	private hasVault(user: FrontUser): boolean {
		return user === OWNER && this.accounts.ownVaultId !== null;
	}

	/** For how many months the owner's plan keeps deleted notes; null for a plan without a limit. */
	setHistoryMonths(months: number | null): void {
		this.accounts.historyMonths = months;
	}

	/** From now on the vault server lists deleted notes in parts of so many. */
	setDeletedNotesPart(notes: number): void {
		this.accounts.deletedNotesPart = notes;
	}

	/** Shares notes with guests directly, as if the owner had invited them one by one. */
	seedGuests(users: readonly FrontUser[], scope: string): void {
		for (const user of users) this.share(user, scope, "viewer");
	}

	/** Shares a note, or with `*` the whole vault, as if the owner had done it. */
	share(user: FrontUser, scope: string, role: Role): void {
		const title = scope === "*" ? "" : titleOf({}, scope);
		this.shares.give(user.userId, { scope, title, role });
	}

	/** Takes back what was shared with someone under this scope, as if the owner had done it. */
	async takeBack(user: FrontUser, scope: string): Promise<void> {
		for (const share of this.shares.of(user.userId)) if (share.scope === scope) await this.revoke(share);
	}

	/** Turns a note's public link on and answers its address, as if the owner had done it. */
	openLinkTo(scope: string, role: LinkChoice["role"]): string {
		const link = this.links.set({ scope, title: titleOf({}, scope), role });
		return this.linkView(link).url;
	}

	/** Turns a note's public link off again. */
	async closeLinkTo(scope: string): Promise<void> {
		for (const link of this.links.all()) if (link.scope === scope) await this.revokeLink(link);
	}

	/** The links of the invitations nobody has accepted yet, as the owner copies them. */
	inviteLinks(): string[] {
		return this.invitations.list().map(({ url }) => url);
	}

	/** Paid seats the owner has now. */
	paidSeats(): number {
		return this.seats.paidSeats;
	}

	/** What was shared with somebody. */
	grantsOf(userId: string): Grant[] {
		return this.shares.grantsOf(userId);
	}

	private records(): AboutNote[] {
		return [...this.shares.all(), ...this.links.all(), ...this.invitations.all()];
	}

	/** Finds out where all the shared notes are now. A test that renames one right after sharing it does so first. */
	follow(): Promise<void> {
		return this.vault.follow(this.records());
	}

	/** What somebody can do in the vault at the moment. */
	private rightsOf(userId: string): Grant[] {
		const grants: Grant[] = userId === OWNER.userId ? [{ scope: "*", role: "editor" }] : this.grantsOf(userId);
		return this.subscription.limit(grants);
	}

	private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
		const path = req.url ?? "/";
		this.sessions.tell(path, req.headers, res);
		const gate = this.sessions.gateAnswer(path, req.headers) ?? this.subscription.answer({ route: routeOf(req), origin: req.headers.origin });
		if (gate) return sendAnswer(res, gate);
		if (NAMES_NOTES.test(path)) await this.follow();
		if (isUnder(path, "/api/shares") || isUnder(path, "/api/links")) return this.sharesApi(req, res);
		const answer = this.pageAnswer(req, path) ?? (await this.accountAnswer(req));
		if (answer) return sendAnswer(res, answer);
		const forward = await this.followedForward(req, path);
		if ("status" in forward) return sendError(res, forward);
		return this.proxy(req, res, forward);
	}

	/** Where a request goes. Whoever is refused may ask for a note under a name it has only just got. */
	private async followedForward(req: IncomingMessage, path: string): Promise<Forward | Refusal> {
		if (this.records().some(isNew)) await this.follow();
		const forward = this.forwardFor(req, path);
		if (forward !== FORBIDDEN) return forward;
		await this.follow();
		return this.forwardFor(req, path);
	}

	/** The front's own page, or where it sends a visitor on; null for the app and all it asks for. */
	private pageAnswer(req: IncomingMessage, path: string): FrontAnswer | null {
		const link = linkAddressOf(path);
		if (link) return linkAnswer(link, this.links.byToken(link.token), { ownerName: OWNER_NAME, readOnly: this.subscription.readOnly !== null });
		const session = this.sessions.answer(path, req.headers);
		if (session) return session;
		const user = this.sessions.userOf(req.headers);
		const invitation = /^\/invites\/([\w-]+)$/u.exec(path);
		if (invitation) return this.accept(invitation[1] ?? "", user);
		return user && !this.hasVault(user) ? pageWithoutVault(path, this.shares.of(user.userId)) : null;
	}

	/** Gives whoever the invitation is for what it offers, and leads there. */
	private accept(id: string, user: FrontUser | null): FrontAnswer {
		const offer = user && this.invitations.accept(id, user.userId);
		if (!user || !offer) return page("This invitation isn’t for you", 403);
		this.shares.give(user.userId, offer);
		this.seats.payFor(this.shares.holders());
		const note = offer.scope === "*" ? [] : [["note", offer.scope]];
		return redirect(`/vaults/${VAULT_ID}/?${new URLSearchParams([...note, ["welcome", "1"]])}`);
	}

	private accountAnswer(req: IncomingMessage): Promise<FrontAnswer | null> {
		const user = this.sessions.userOf(req.headers);
		const grants = user ? this.rightsOf(user.userId) : [];
		return this.accounts.answer(routeOf(req), { user, grants, body: () => readJson(req) });
	}

	private forwardFor(req: IncomingMessage, path: string): Forward | Refusal {
		const user = this.sessions.readerOf(req.headers);
		const method = req.method ?? "GET";
		const link = linkAddressOf(path);
		if (link && asksTheServer(link)) return this.linkForward(link, method);
		const shared = SHARED_PATH.exec(path);
		if (shared) return this.sharedForward(user, shared[1] ?? "", { method, path: shared[2] ?? "" });
		if (isUnder(path, "/v1")) return this.ownVaultForward(user, path);
		return { upstream: upstreamOf(this.options.previewUrl), path, authorization: null, prefix: "" };
	}

	/** `/v1`: the owner's vault with the token; nobody else has a vault of their own. */
	private ownVaultForward(user: FrontUser | null, path: string): Forward | Refusal {
		if (!user) return UNAUTHORIZED;
		if (!this.hasVault(user)) return NO_VAULT;
		return this.ownerForward({ path, prefix: "" });
	}

	/** The owner's rights: everything, until the subscription ends. */
	private ownerForward(route: { path: string; prefix: string }): Forward {
		const rights = this.rightsOf(OWNER.userId);
		const token = this.subscription.readOnly ? mintTicket(this.options.token, { sub: OWNER.userId, grants: rights }) : this.options.token;
		return this.serverForward(route, `Bearer ${token}`);
	}

	/** `/vaults/<id>/v1`: what is shared with whoever is logged in. */
	private sharedForward(user: FrontUser | null, vaultId: string, request: VaultRequest): Forward | Refusal {
		if (!user) return UNAUTHORIZED;
		if (vaultId !== VAULT_ID) return NOT_FOUND;
		const route = { path: request.path, prefix: `/vaults/${vaultId}` };
		if (user === OWNER) return this.ownerForward(route);
		const grants = this.rightsOf(user.userId);
		if (grants.length === 0) return NOT_FOUND;
		return this.ticketForward(route, request, { sub: user.userId, grants, author: authorOf(user) });
	}

	/** `/links/<token>/v1`: `link:<id>` on that one note, named "Link visitor", whoever it is. */
	private linkForward({ token, path, search }: LinkAddress, method: string): Forward | Refusal {
		const link = this.links.byToken(token);
		if (!link) return { status: 404, code: "link_off" };
		const request = { method, path: `${path}${search}` };
		const route = { path: request.path, prefix: `/links/${token}` };
		return this.ticketForward(route, request, { sub: linkSubject(link), grants: this.subscription.limit(linkGrants(link)), author: LINK_AUTHOR });
	}

	/** On to the server with a ticket for these grants, unless they don't reach that far. */
	private ticketForward(route: { path: string; prefix: string }, request: VaultRequest, claims: TicketClaims): Forward | Refusal {
		if (!isWithinReach(request, claims.grants)) return FORBIDDEN;
		return this.serverForward(route, `Bearer ${mintTicket(this.options.token, claims)}`);
	}

	private serverForward(route: { path: string; prefix: string }, authorization: string): Forward {
		const path = this.accounts.inParts(route.path);
		return { upstream: upstreamOf(this.options.remoteUrl), ...route, path, authorization };
	}

	private proxy(req: IncomingMessage, res: ServerResponse, forward: Forward): void {
		const headers = { ...req.headers, host: `${forward.upstream.host}:${forward.upstream.port}` };
		delete headers.cookie;
		if (forward.authorization !== null) headers.authorization = forward.authorization;
		if (forward.path.startsWith("/v1/collab/tickets")) {
			const user = this.sessions.userOf(req.headers)?.userId ?? "anonymous";
			this.ticketRequests.set(user, (this.ticketRequests.get(user) ?? 0) + 1);
		}
		const upstream = httpRequest(
			{ ...forward.upstream, method: req.method, path: forward.path, headers },
			(answer) => void this.followed(answer).then(() => this.relay(answer, res, forward)),
		);
		upstream.on("error", () => sendError(res, { status: 502, code: "upstream_unreachable" }));
		req.pipe(upstream);
	}

	/** The server says on its answers when a note isn't where the ticket had it. That is for the front alone. */
	private async followed({ headers }: IncomingMessage): Promise<void> {
		const { [MOVED_HEADER]: moved } = headers;
		delete headers[MOVED_HEADER];
		if (moved) await this.follow();
	}

	private relay(answer: IncomingMessage, res: ServerResponse, forward: Forward): void {
		const rewrite = forward.prefix !== "" && forward.path.startsWith("/v1/collab/tickets") && answer.statusCode === 200;
		if (!rewrite) {
			res.writeHead(answer.statusCode ?? 502, withPagePolicy(answer.headers));
			answer.pipe(res);
			return;
		}
		const chunks: Buffer[] = [];
		answer.on("data", (chunk: Buffer) => chunks.push(chunk));
		answer.on("end", () => {
			const body = JSON.parse(Buffer.concat(chunks).toString()) as { path: string };
			sendJson(res, 200, { ...body, path: `${forward.prefix}${body.path}` });
		});
	}

	/** Websockets: the collab channel, own or shared; the server checks the ticket in the URL. */
	private upgrade(req: IncomingMessage, client: Socket, head: Buffer): void {
		const path = req.url ?? "/";
		const upstreamPath = BELOW_PREFIX.exec(path)?.[1] ?? path;
		if (!upstreamPath.startsWith("/v1/collab/")) {
			client.destroy();
			return;
		}
		const { host, port } = upstreamOf(this.options.remoteUrl);
		const upstream = connect(port, host, () => {
			const lines = [`GET ${upstreamPath} HTTP/1.1`];
			for (let index = 0; index < req.rawHeaders.length; index += 2) {
				const name = req.rawHeaders[index] ?? "";
				if (name.toLowerCase() === "cookie") continue;
				lines.push(`${name}: ${req.rawHeaders[index + 1] ?? ""}`);
			}
			upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
			if (head.length > 0) upstream.write(head);
			client.pipe(upstream).pipe(client);
		});
		const close = () => {
			client.destroy();
			upstream.destroy();
		};
		upstream.on("error", close);
		client.on("error", close);
		upstream.on("close", close);
		client.on("close", close);
	}

	// ── The share API ───────────────────────────────────────────────────────

	private async sharesApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
		const user = this.sessions.userOf(req.headers);
		if (!user) return sendError(res, UNAUTHORIZED);
		const route = routeOf(req);
		const exact = this.exactRoutes(req, res, user).get(route);
		if (exact) return exact();
		const invitation = user === OWNER ? this.invitations.answer(route, await readJson(req)) : null;
		if (invitation) return sendAnswer(res, invitation);
		return this.deleteRoute(res, user, route);
	}

	private exactRoutes(req: IncomingMessage, res: ServerResponse, user: FrontUser): Map<string, () => Promise<void> | void> {
		return new Map<string, () => Promise<void> | void>([
			["POST /api/links", () => this.setLink(req, res, user)],
			["POST /api/shares", () => this.create(req, res, user)],
			["GET /api/shares", () => this.list(res, user)],
			["GET /api/shares/incoming", () => this.incoming(res, user)],
		]);
	}

	/** `DELETE /api/links/<id>` turns a link off, `DELETE /api/shares/<id>` ends a share. */
	private async deleteRoute(res: ServerResponse, user: FrontUser, route: string): Promise<void> {
		const link = /^DELETE \/api\/links\/(.+)$/u.exec(route);
		if (link) return this.removeLink(res, user, link[1] ?? "");
		const share = /^DELETE \/api\/shares\/(.+)$/u.exec(route);
		if (share) return this.remove(res, user, share[1] ?? "");
		sendError(res, NOT_FOUND);
	}

	/** The owner revokes, or the invitee leaves; anyone else is told there is no such share. */
	private async remove(res: ServerResponse, user: FrontUser, id: string): Promise<void> {
		const share = this.shares.byId(id);
		if (!share || !mayRemove(user, share)) return sendError(res, NOT_FOUND);
		await this.revoke(share);
		sendJson(res, 200, { revoked: true });
	}

	private view(share: ShareRecord) {
		const { granteeUserId, ...record } = share;
		return { ...record, ...UNTOLD, vaultId: VAULT_ID, grantee: person(granteeUserId) };
	}

	private linkView(link: LinkRecord) {
		return this.links.view(link, { origin: this.origin, vaultId: VAULT_ID });
	}

	private list(res: ServerResponse, user: FrontUser): void {
		const body = user === OWNER
			? {
					vaultId: VAULT_ID,
					shares: this.shares.open().map((share) => this.view(share)),
					invitations: this.invitations.list(),
					seats: this.seats.summary(this.invitations.holders()),
					links: this.links.open().map((link) => this.linkView(link)),
				}
			: { shares: [] };
		sendJson(res, 200, body);
	}

	private incoming(res: ServerResponse, user: FrontUser): void {
		const { name } = this.accounts.vault();
		const from = { owner: person(OWNER.userId), vault: { name }, base: `/vaults/${VAULT_ID}` };
		const shares = this.shares.of(user.userId).map((share) => ({ ...this.view(share), ...from }));
		sendJson(res, 200, { shares });
	}

	private async create(req: IncomingMessage, res: ServerResponse, user: FrontUser): Promise<void> {
		if (user !== OWNER) return sendError(res, NOT_FOUND);
		const body = await readJson(req);
		const offer = offerOf(body);
		const grantee = findInvitee(body);
		const contact = contactOf(body);
		if (!offer) return sendError(res, INVALID_REQUEST);
		if (grantee === OWNER) return sendError(res, { status: 400, code: "own_account" });
		if (!(await this.vault.has(offer.scope))) return sendError(res, NOTE_NOT_FOUND);
		if (grantee && this.isGivenAtOnce(grantee, offer)) return this.give(res, grantee, offer);
		if (!contact) return sendError(res, INVALID_REQUEST);
		sendAnswer(res, this.invitations.invite(contact, offer, body.confirmSeat === true));
	}

	/** A single note needs no acceptance, nor does another role for a member. */
	private isGivenAtOnce({ userId }: FrontUser, { scope }: Offer): boolean {
		return scope !== "*" || this.grantsOf(userId).some((grant) => grant.scope === "*");
	}

	private async give(res: ServerResponse, grantee: FrontUser, offer: Offer): Promise<void> {
		if (this.seats.isFullFor({ person: grantee.userId, scope: offer.scope }, this.invitations.holders()))
			return sendError(res, { status: 402, code: "guest_limit" });
		const { share, previous } = this.shares.give(grantee.userId, offer);
		if (previous?.role === "editor" && share.role === "viewer") await this.pushRevocation(grantee.userId);
		const answer = { share: this.view(share) };
		if (previous) return sendJson(res, 200, answer);
		sendJson(res, 201, { ...answer, sent: true });
	}

	/** Turns a note's link on or changes it; a downgrade closes what the new role no longer covers. */
	private async setLink(req: IncomingMessage, res: ServerResponse, user: FrontUser): Promise<void> {
		if (user !== OWNER) return sendError(res, NOT_FOUND);
		const choice = linkChoiceOf(await readJson(req));
		if (!choice) return sendError(res, INVALID_REQUEST);
		if (!(await this.vault.has(choice.scope))) return sendError(res, NOTE_NOT_FOUND);
		const link = this.links.set(choice);
		await this.pushRevocationOf(linkSubject(link), linkGrants(link));
		sendJson(res, 200, { link: this.linkView(link) });
	}

	private async removeLink(res: ServerResponse, user: FrontUser, id: string): Promise<void> {
		const link = this.links.byId(id);
		if (user !== OWNER || !link) return sendError(res, NOT_FOUND);
		await this.revokeLink(link);
		sendJson(res, 200, { revoked: true });
	}

	private async revokeLink(link: LinkRecord): Promise<void> {
		this.links.remove(link.id);
		await this.pushRevocationOf(linkSubject(link), []);
	}

	private async revoke(share: ShareRecord): Promise<void> {
		this.shares.remove(share.id);
		await this.pushRevocation(share.granteeUserId);
	}

	/** As the Worker does: the server closes what the user's remaining grants no longer cover. */
	private pushRevocation(subject: string): Promise<void> {
		return this.pushRevocationOf(subject, this.rightsOf(subject));
	}

	private async pushRevocationOf(subject: string, grants: object[]): Promise<void> {
		await this.vault.post("/v1/access/revocations", { subject, grants, before: Date.now() });
	}
}

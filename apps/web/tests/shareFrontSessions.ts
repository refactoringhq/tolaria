import type { IncomingHttpHeaders, ServerResponse } from "node:http";
import { ACCOUNT_COOKIE, cookie } from "./shareFrontAccounts";
import { type FrontAnswer, page, redirect } from "./shareFrontAnswers";

/**
 * Who is logged in at the stand-in front end (TOL-639). A cookie names the person; whether their
 * session still counts is only known here, as with the hosted front:
 *
 * - `/login?next=…`: a link for each person, in place of a password.
 * - `/auth/as/<id>?next=…`: what that link does. Their session starts, and the browser goes on.
 * - `/auth/done`: where logging in again in a tab of its own ends. It tells the other tabs.
 * - A page of the app names the person it was loaded for in its token. Once somebody else is
 *   logged in, its requests to a vault are refused like those of someone without a session.
 *
 * Whoever was logged out from another browser hears it with the next answer (TOL-677): their
 * `tolaria_account` says `none` from then on, unlike after a session that ran out.
 *
 * With `guarded` on, a gate stands in front of everything, as Cloudflare Access does on staging:
 * whoever comes without its cookie is led to a page of the gate's own.
 */

/** The gate's pass, which every window of the specs has. */
export const GATE_COOKIE = "tolaria-e2e-gate";
const GATE_PAGE = "/gate";
/** What is answered for whoever is logged in, unlike the app's files. */
const ASKED_FOR_SOMEBODY = /^\/(?:api|v1)\//;

interface Person {
	userId: string;
	email: string;
}

interface SessionOptions<User extends Person> {
	people: readonly User[];
	/** The cookie that stands for the session. */
	sessionCookie: string;
}

function cookieValue(
	{ cookie: sent = "" }: IncomingHttpHeaders,
	name: string,
): string | undefined {
	const cookies = sent.split(";").map((part) => part.trim());
	return cookies
		.find((part) => part.startsWith(`${name}=`))
		?.slice(name.length + 1);
}

/** Where a visitor goes after logging in: an address on this origin, or the app. */
function nextOf(query: URLSearchParams): string {
	const next = query.get("next") ?? "/";
	return /^\/(?!\/)/u.test(next) ? next : "/";
}

export class SessionDesk<User extends Person> {
	/** Whether the gate stands in front of everything. */
	guarded = false;
	private readonly options: SessionOptions<User>;
	private readonly ended = new Set<string>();
	private readonly loggedOut = new Set<string>();

	constructor(options: SessionOptions<User>) {
		this.options = options;
	}

	reset(): void {
		this.guarded = false;
		this.ended.clear();
		this.loggedOut.clear();
	}

	/** Whoever sent the request, as long as their session counts. */
	userOf(headers: IncomingHttpHeaders): User | null {
		const id = cookieValue(headers, this.options.sessionCookie);
		const user = this.options.people.find(({ userId }) => userId === id);
		return user && !this.ended.has(user.userId) ? user : null;
	}

	/** Whoever asks for a vault: nobody when the page they ask from was loaded for somebody else. */
	readerOf(headers: IncomingHttpHeaders): User | null {
		const user = this.userOf(headers);
		const named = headers.authorization?.split(":").at(1);
		return named && named !== user?.userId ? null : user;
	}

	/** Their session has run out: the cookie is still there, but nothing accepts it. */
	end({ userId }: Person): void {
		this.ended.add(userId);
	}

	/** They logged this browser out from another one. */
	endFromElsewhere(user: Person): void {
		this.end(user);
		this.loggedOut.add(user.userId);
	}

	/** Tells a browser that was logged out from another one so, along with whatever it asked for its person. */
	tell(path: string, headers: IncomingHttpHeaders, res: ServerResponse): void {
		if (!ASKED_FOR_SOMEBODY.test(path)) return;
		const id = cookieValue(headers, this.options.sessionCookie) ?? "";
		if (this.loggedOut.has(id))
			res.setHeader("set-cookie", cookie(ACCOUNT_COOKIE, "none"));
	}

	/** The gate's answer to whoever has no pass, or null for everyone it lets through. */
	gateAnswer(
		address: string,
		headers: IncomingHttpHeaders,
	): FrontAnswer | null {
		if (address === GATE_PAGE) return page("Who are you?");
		const passes = !this.guarded || cookieValue(headers, GATE_COOKIE);
		return passes ? null : redirect(GATE_PAGE);
	}

	/** The pages for logging in, or null for any other address. */
	answer(address: string, headers: IncomingHttpHeaders): FrontAnswer | null {
		const { pathname, searchParams } = new URL(address, "http://front.test");
		if (pathname === "/login") return this.logInPage(searchParams);
		if (pathname === "/auth/done") return this.donePage(headers);
		const id = /^\/auth\/as\/(\w+)$/u.exec(pathname)?.at(1);
		return id ? this.start(id, nextOf(searchParams)) : null;
	}

	private logInPage(asked: URLSearchParams): FrontAnswer {
		const query = new URLSearchParams({ next: nextOf(asked) });
		const links = this.options.people.map(
			({ userId, email }) =>
				`<p><a href="/auth/as/${userId}?${query}">${email}</a></p>`,
		);
		return page("Log in to Tolaria", 200, links.join(""));
	}

	private start(id: string, next: string): FrontAnswer {
		this.ended.delete(id);
		this.loggedOut.delete(id);
		const cookies = [
			cookie(this.options.sessionCookie, id),
			cookie(ACCOUNT_COOKIE, id),
		];
		return redirect(next, { "set-cookie": cookies });
	}

	private donePage(headers: IncomingHttpHeaders): FrontAnswer {
		const userId = this.userOf(headers)?.userId;
		const message = JSON.stringify({ type: "logged-in", userId });
		const script = `new BroadcastChannel("tolaria-session").postMessage(${message})`;
		return page("You’re logged in", 200, `<script>${script}</script>`);
	}
}

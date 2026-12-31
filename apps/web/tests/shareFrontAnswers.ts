import type { IncomingHttpHeaders, OutgoingHttpHeaders } from "node:http";

/** What the stand-in front end answers itself, without asking the vault's server. */
export interface FrontAnswer {
	status: number;
	headers: OutgoingHttpHeaders;
	body?: string | Buffer;
}

export function json(
	status: number,
	body: object,
	headers: OutgoingHttpHeaders = {},
): FrontAnswer {
	return {
		status,
		headers: {
			"content-type": "application/json",
			"cache-control": "no-store",
			...headers,
		},
		body: JSON.stringify(body),
	};
}

export function refusal(status: number, code: string): FrontAnswer {
	return json(status, { error: { code, message: code } });
}

/** A page of the front's own: its title, and below it what a test needs to click on. */
export function page(title: string, status = 200, content = ""): FrontAnswer {
	return {
		status,
		headers: { "content-type": "text/html; charset=utf-8" },
		body: `<!doctype html><title>${title}</title><h1>${title}</h1>${content}`,
	};
}

export function redirect(
	location: string,
	headers: OutgoingHttpHeaders = {},
): FrontAnswer {
	return { status: 302, headers: { location, ...headers } };
}

/** What the pages of the hosted front may load, word for word. */
const PAGE_POLICY = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
	"img-src 'self' data: blob:",
	"font-src 'self' data:",
	"frame-ancestors 'none'",
].join("; ");

/** The app's page has the policy of the hosted front: what that blocks isn't shown here, either. */
export function withPagePolicy(
	headers: IncomingHttpHeaders,
): OutgoingHttpHeaders {
	if (!headers["content-type"]?.startsWith("text/html")) return headers;
	return { ...headers, "content-security-policy": PAGE_POLICY };
}

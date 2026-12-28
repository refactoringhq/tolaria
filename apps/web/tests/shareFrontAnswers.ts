import type { OutgoingHttpHeaders } from "node:http";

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

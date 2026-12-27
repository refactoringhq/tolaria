import { isLoggedOut, refreshAccount } from "./accountStore";
import { hasAccounts } from "./hostedFront";
import { isStillTheirs } from "./pagePerson";

/**
 * A request nobody answered because the session has ended. Like a lost connection, it says
 * nothing about what the person may open: no note is closed and no change is given up.
 */
export class LoggedOutError extends Error {
	constructor() {
		super("The session has ended");
		this.name = "LoggedOutError";
	}
}

function unanswered(): Promise<never> {
	return Promise.reject(new LoggedOutError());
}

/** An answer to a session that has ended, or to somebody else's, is no answer to this page. */
function answerFor(response: Response): Response | Promise<never> {
	if (!isStillTheirs()) return unanswered();
	if (response.status !== 401) return response;
	void refreshAccount();
	return unanswered();
}

/**
 * `fetch` for everything a page asks in its person's name (TOL-639): the vault, its shares, its
 * history. Once the session has ended nothing goes out until the same person has logged in
 * again, and nothing ever goes out as somebody else. Without accounts it is plain `fetch`.
 */
export const accountFetch: typeof fetch = (input, init) => {
	if (!hasAccounts()) return fetch(input, init);
	if (isLoggedOut() || !isStillTheirs()) return unanswered();
	return fetch(input, init).then(answerFor);
};

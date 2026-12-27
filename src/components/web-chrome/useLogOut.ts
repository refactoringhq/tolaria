import { useState } from "react";
import { logOut } from "../../lib/account/logOut";
import { countOfflineEdits } from "../../lib/offline/offlineEdits";

/** What the person has to know before they are logged out, or why they still aren't. */
export type LogOutQuestion =
	| { kind: "unsent"; count: number }
	| { kind: "unreachable" };

/**
 * Logging out, with a question first when it would delete changes that no server has. The last
 * question stays while its dialog closes, so its text doesn't change on the way out.
 */
export function useLogOut() {
	const [question, setQuestion] = useState<LogOutQuestion>({
		kind: "unreachable",
	});
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const say = (next: LogOutQuestion) => {
		setQuestion(next);
		setOpen(true);
	};
	const leave = async () => {
		setBusy(true);
		try {
			await logOut();
		} catch {
			say({ kind: "unreachable" });
			setBusy(false);
		}
	};
	const ask = async () => {
		const count = await countOfflineEdits();
		if (count > 0) say({ kind: "unsent", count });
		else await leave();
	};
	return { question, open, busy, ask, leave, close: () => setOpen(false) };
}

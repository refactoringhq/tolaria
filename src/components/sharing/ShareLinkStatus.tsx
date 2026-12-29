import type { ShareFeedback } from "./useShareInvite";

/** How the last change to a public link went. */
export function ShareLinkStatus({
	feedback,
}: {
	feedback: ShareFeedback | null;
}) {
	if (!feedback) return null;
	const failed = feedback.kind === "error";
	return (
		<p
			role={failed ? "alert" : "status"}
			className={`m-0 text-xs ${failed ? "text-[var(--accent-red)]" : "text-muted-foreground"}`}
			data-testid="share-link-status"
		>
			{feedback.text}
		</p>
	);
}

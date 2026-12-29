import type { ReactNode } from "react";

interface ShareRowProps {
	name: string;
	/** The small line below the name. */
	detail: ReactNode;
	testId: string;
	/** What can be done about it. */
	children: ReactNode;
}

/** One line of a sharing dialog's list: someone, a public link, or what was shared with the person. */
export function ShareRow({ name, detail, testId, children }: ShareRowProps) {
	return (
		<li className="flex min-w-0 items-center gap-2" data-testid={testId}>
			<div className="flex min-w-0 flex-1 flex-col">
				<span className="truncate text-sm text-foreground">{name}</span>
				<span className="break-words text-xs text-muted-foreground">
					{detail}
				</span>
			</div>
			{children}
		</li>
	);
}

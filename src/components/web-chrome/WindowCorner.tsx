import type { ReactNode } from "react";

const INSET = "calc(2 * var(--workspace-inset))";

/**
 * The window's bottom corner, opposite the AI button, for the floating controls that a sidebar
 * would hold.
 */
export function WindowCorner({ children }: { children: ReactNode }) {
	return (
		<div
			className="absolute z-30 flex max-w-[calc(100%-4rem)] items-center gap-2"
			style={{ insetInlineStart: INSET, bottom: INSET }}
		>
			{children}
		</div>
	);
}

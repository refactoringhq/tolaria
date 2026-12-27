import type { CSSProperties } from "react";

/** The look of a notice in the bar under the app: about updates, and the web app's own ones. */
export const bannerStyle = {
	display: "flex",
	alignItems: "center",
	gap: 10,
	padding: "6px 12px",
	background: "var(--fill-primary)",
	borderBottom: "none",
	fontSize: 13,
	color: "var(--text-on-fill)",
	flexShrink: 0,
} satisfies CSSProperties;

export const iconStyle = {
	color: "var(--text-on-fill)",
	flexShrink: 0,
} satisfies CSSProperties;

export const primaryActionStyle = {
	marginLeft: "auto",
	padding: "3px 10px",
	background: "var(--text-on-fill)",
	color: "var(--fill-primary)",
	fontSize: 12,
	fontWeight: 500,
} satisfies CSSProperties;

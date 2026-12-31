import { type Icon, X } from "@phosphor-icons/react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { usePhoneLayout } from "../../hooks/usePhoneLayout";
import {
	bannerStyle,
	iconStyle,
	primaryActionStyle,
} from "../announcementBarStyle";

/**
 * How much a notice asks for: `info` is the look of the desktop's announcements, `warning` and
 * `danger` are for what stops working, `quiet` for what the reader can't do anything about.
 */
type NoticeTone = "info" | "warning" | "danger" | "quiet";

function toneOf(fill: string, text: string, line?: string): CSSProperties {
	return {
		"--notice-fill": `var(${fill})`,
		"--notice-text": `var(${text})`,
		background: "var(--notice-fill)",
		color: "var(--notice-text)",
		borderTop: line && `1px solid var(${line})`,
	} as CSSProperties;
}

const TONES = new Map<NoticeTone, CSSProperties>([
	["info", toneOf("--fill-primary", "--text-on-fill")],
	[
		"warning",
		toneOf(
			"--feedback-warning-bg",
			"--feedback-warning-text",
			"--feedback-warning-border",
		),
	],
	["danger", toneOf("--fill-destructive", "--text-on-fill")],
	["quiet", toneOf("--muted", "--foreground", "--border")],
]);

/** On a phone the text gets the whole width, and what to do about it a line of its own below. */
const PHONE_BAR = {
	flexWrap: "wrap",
	gap: "8px 10px",
	padding: "10px 12px",
} satisfies CSSProperties;

const PHONE_ICON = {
	alignSelf: "flex-start",
	marginTop: 3,
} satisfies CSSProperties;

const PHONE_ACTIONS = {
	flexBasis: "100%",
	order: 1,
	paddingInlineStart: 24,
} satisfies CSSProperties;

const PHONE_ACTION = {
	marginLeft: 0,
	padding: "6px 12px",
} satisfies CSSProperties;

/** A click in the bar leaves the cursor in the note. */
const keepCursor: ComponentProps<typeof Button>["onMouseDown"] = (event) =>
	event.preventDefault();

/** A notice's button; with `asChild` its link. */
export function NoticeAction(button: ComponentProps<typeof Button>) {
	const phone = usePhoneLayout(true);
	return (
		<Button
			size="xs"
			className="h-auto"
			style={{
				...primaryActionStyle,
				background: "var(--notice-text)",
				color: "var(--notice-fill)",
				...(phone && PHONE_ACTION),
			}}
			onMouseDown={keepCursor}
			{...button}
		/>
	);
}

/** Something else to do about it, before the button. */
export function NoticeLink(button: ComponentProps<typeof Button>) {
	return (
		<Button
			variant="link"
			size="xs"
			className="underline focus-visible:ring-current"
			style={{ color: "inherit" }}
			onMouseDown={keepCursor}
			{...button}
		/>
	);
}

interface WebNoticeBarProps {
	icon: Icon;
	children: ReactNode;
	tone?: NoticeTone;
	/** What to do about it: `NoticeAction`, and `NoticeLink` before it. */
	action?: ReactNode;
	/** For a notice that can be put away. */
	close?: { label: string; onClose: () => void };
}

function CloseNotice({
	label,
	onClose,
}: NonNullable<WebNoticeBarProps["close"]>) {
	return (
		<Button
			variant="ghost"
			size="icon-xs"
			className="hover:bg-transparent focus-visible:ring-current"
			style={{ color: "inherit" }}
			aria-label={label}
			onMouseDown={keepCursor}
			onClick={onClose}
		>
			<X size={14} />
		</Button>
	);
}

/** What the web app has to say until it is settled, where the desktop app announces its updates. */
export function WebNoticeBar({
	icon: NoticeIcon,
	children,
	tone = "info",
	action,
	close,
}: WebNoticeBarProps) {
	const phone = usePhoneLayout(true);
	return (
		<div
			role="status"
			data-testid="web-notice"
			style={{ ...bannerStyle, ...TONES.get(tone), ...(phone && PHONE_BAR) }}
		>
			<NoticeIcon
				size={14}
				style={{
					...iconStyle,
					color: "inherit",
					...(phone && PHONE_ICON),
				}}
			/>
			<span className="min-w-0 flex-1">{children}</span>
			{action && (
				<div
					className="flex shrink-0 items-center gap-2"
					style={phone ? PHONE_ACTIONS : undefined}
				>
					{action}
				</div>
			)}
			{close && <CloseNotice {...close} />}
		</div>
	);
}

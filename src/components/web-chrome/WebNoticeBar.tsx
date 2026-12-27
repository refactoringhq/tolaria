import type { Icon } from "@phosphor-icons/react";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { usePhoneLayout } from "../../hooks/usePhoneLayout";
import {
	bannerStyle,
	iconStyle,
	primaryActionStyle,
} from "../announcementBarStyle";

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
	paddingInlineStart: 24,
} satisfies CSSProperties;

/** A notice's button; with `asChild` its link. A click on it leaves the cursor in the note. */
export function NoticeAction(button: ComponentProps<typeof Button>) {
	const phone = usePhoneLayout(true);
	const padding = phone ? "6px 12px" : primaryActionStyle.padding;
	return (
		<Button
			size="xs"
			className="h-auto"
			style={{ ...primaryActionStyle, padding }}
			onMouseDown={(event) => event.preventDefault()}
			{...button}
		/>
	);
}

interface WebNoticeBarProps {
	icon: Icon;
	children: ReactNode;
	/** What to do about it: `NoticeAction`. */
	action: ReactNode;
}

/** What the web app has to say until it is settled, where the desktop app announces its updates. */
export function WebNoticeBar({
	icon: NoticeIcon,
	children,
	action,
}: WebNoticeBarProps) {
	const phone = usePhoneLayout(true);
	return (
		<div
			role="status"
			data-testid="web-notice"
			style={{ ...bannerStyle, ...(phone && PHONE_BAR) }}
		>
			<NoticeIcon
				size={14}
				style={{ ...iconStyle, ...(phone && PHONE_ICON) }}
			/>
			<span className="min-w-0 flex-1">{children}</span>
			<div
				className="flex shrink-0 items-center"
				style={phone ? PHONE_ACTIONS : undefined}
			>
				{action}
			</div>
		</div>
	);
}

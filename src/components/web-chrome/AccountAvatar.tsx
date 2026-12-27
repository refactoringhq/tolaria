import { cn } from "@/lib/utils";
import {
	initials,
	userColor,
} from "../../../packages/collab-client/src/presence";
import { publicName } from "../../lib/account/accountNames";
import type { AccountUser } from "../../lib/account/accountTypes";

interface AccountAvatarProps {
	user: AccountUser;
	/** Its size. */
	className: string;
}

/** The person's initials in the color others see them in. */
export function AccountAvatar({ user, className }: AccountAvatarProps) {
	const name = publicName(user) ?? user.id;
	return (
		<span
			aria-hidden
			className={cn(
				"inline-flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-text-on-fill",
				className,
			)}
			style={{ backgroundColor: userColor(name) }}
		>
			{initials(name)}
		</span>
	);
}

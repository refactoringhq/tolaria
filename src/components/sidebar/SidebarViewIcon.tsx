import { Funnel } from "@phosphor-icons/react";
import { NoteTitleIcon } from "../NoteTitleIcon";
import type { ViewAccent } from "./viewAccent";

interface SidebarViewIconProps {
	icon: string | null;
	accent: ViewAccent | null;
	filled: boolean;
	size?: number;
}

/** A saved view's icon in its own color: filled when the row is active or pinned, outlined otherwise. */
export function SidebarViewIcon({
	icon,
	accent,
	filled,
	size = 16,
}: SidebarViewIconProps) {
	const weight = filled ? "fill" : "regular";
	if (icon)
		return (
			<NoteTitleIcon
				icon={icon}
				size={size}
				color={accent?.color}
				weight={weight}
			/>
		);
	return (
		<Funnel
			size={size}
			weight={weight}
			style={accent ? { color: accent.color } : undefined}
		/>
	);
}

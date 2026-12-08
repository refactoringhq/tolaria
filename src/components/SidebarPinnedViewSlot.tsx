import { type IconProps, PushPin, X } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "../lib/i18n";
import { translate } from "../lib/i18n";
import type { SidebarSelection, ViewFile } from "../types";
import { isSelectionActive } from "../utils/sidebarSelection";
import { NavItem } from "./SidebarParts";
import { SidebarViewIcon } from "./sidebar/SidebarViewIcon";
import { resolveViewAccent } from "./sidebar/viewAccent";

/** A pinned view keeps its filled icon in its own color, active or not. */
function pinnedViewIcon(view: ViewFile): ComponentType<IconProps> {
	const accent = resolveViewAccent(view.definition.color);
	return function PinnedViewIcon({ size = 16 }: IconProps) {
		const iconSize = typeof size === "number" ? size : 16;
		return (
			<SidebarViewIcon
				icon={view.definition.icon}
				accent={accent}
				filled
				size={iconSize}
			/>
		);
	};
}

function PinnedViewUnpinButton({
	locale,
	onUnpin,
}: {
	locale: AppLocale;
	onUnpin?: () => void;
}) {
	const label = translate(locale, "sidebar.action.unpinView");
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-xs"
			aria-label={label}
			title={label}
			className="absolute right-[12.25px] top-1/2 z-10 h-5 w-5 -translate-y-1/2 p-0 opacity-0 group-hover/pinned:opacity-100 focus-visible:opacity-100"
			onClick={(event) => {
				event.stopPropagation();
				onUnpin?.();
			}}
		>
			<X size={14} />
		</Button>
	);
}

export function SidebarPinnedViewSlot({
	view,
	locale,
	selection,
	onSelect,
	onUnpin,
}: {
	view: ViewFile;
	locale: AppLocale;
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	onUnpin?: () => void;
}) {
	const isActive = isSelectionActive(selection, {
		kind: "view",
		filename: view.filename,
		rootPath: view.rootPath,
	});
	const Icon = pinnedViewIcon(view);
	return (
		<div
			className="group/pinned relative shrink-0"
			data-testid="pinned-view-slot"
			style={{ padding: "4px 6px" }}
		>
			<NavItem
				icon={Icon}
				label={view.definition.name}
				isActive={isActive}
				onClick={() =>
					onSelect({
						kind: "view",
						filename: view.filename,
						rootPath: view.rootPath,
					})
				}
				trailingAdornment={
					<span
						className="shrink-0 text-muted-foreground group-hover/pinned:opacity-0"
						aria-hidden="true"
					>
						<PushPin size={14} weight="fill" />
					</span>
				}
			/>
			<PinnedViewUnpinButton locale={locale} onUnpin={onUnpin} />
		</div>
	);
}

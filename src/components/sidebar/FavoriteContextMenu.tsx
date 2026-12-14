import { PushPinSimple } from "@phosphor-icons/react";
import type { RefObject } from "react";
import { type AppLocale, translate } from "../../lib/i18n";
import { ContextMenu, ContextMenuItem } from "../ContextMenu";
import {
	type ContextMenuPoint,
	getContextMenuPositionStyle,
} from "../contextMenuPosition";

/** The right-click menu of a Favorites row: pin it like a saved view. */
export function FavoriteContextMenu({
	pos,
	locale,
	innerRef,
	onPin,
}: {
	pos: ContextMenuPoint | null;
	locale: AppLocale;
	innerRef: RefObject<HTMLDivElement | null>;
	onPin: () => void;
}) {
	if (!pos) return null;
	return (
		<ContextMenu
			innerRef={innerRef}
			style={getContextMenuPositionStyle(pos)}
			dataTestId="sidebar-favorite-context-menu"
		>
			<ContextMenuItem onClick={onPin}>
				<PushPinSimple size={14} />
				{translate(locale, "sidebar.action.pinFavorite")}
			</ContextMenuItem>
		</ContextMenu>
	);
}

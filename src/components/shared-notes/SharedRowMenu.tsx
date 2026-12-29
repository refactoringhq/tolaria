import { SignOut } from "@phosphor-icons/react";
import { type AppLocale, translate } from "../../lib/i18n";
import { askToLeave } from "../../lib/sharing/leavingShare";
import { ContextMenu, ContextMenuItem } from "../ContextMenu";
import { getContextMenuPositionStyle } from "../contextMenuPosition";
import { useContextMenu } from "../useContextMenu";
import type { SharedRow } from "./sharedRows";

/** The menu a row of "Shared with me" opens at the pointer, or at a long press. */
export function useSharedRowMenu(locale: AppLocale) {
	const {
		closeContextMenu,
		contextMenu,
		contextMenuRef,
		openContextMenuFromPointer: openRowMenu,
	} = useContextMenu<SharedRow>();
	const leave = ({ share, title }: SharedRow) => {
		closeContextMenu();
		askToLeave(share, title);
	};
	const rowMenu = contextMenu && (
		<ContextMenu
			innerRef={contextMenuRef}
			style={getContextMenuPositionStyle(contextMenu.pos)}
			dataTestId="shared-note-context-menu"
		>
			<ContextMenuItem
				role="menuitem"
				onClick={() => leave(contextMenu.target)}
				testId="shared-note-leave"
			>
				<SignOut size={14} className="shrink-0" />
				<span className="min-w-0 flex-1 truncate text-left">
					{translate(locale, "sharing.leave.action")}
				</span>
			</ContextMenuItem>
		</ContextMenu>
	);
	return { openRowMenu, rowMenu };
}

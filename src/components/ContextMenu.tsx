import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

export const CONTEXT_MENU_MIN_WIDTH = "8rem";
export const CONTEXT_MENU_MAX_WIDTH = "22rem";

const surfaceClassName =
	"fixed z-[12000] flex min-w-[8rem] max-w-[min(22rem,calc(100vw-16px))] flex-col overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md";
const itemClassName =
	"flex h-8 shrink-0 cursor-default items-center justify-start gap-2 rounded-sm px-2 text-left text-sm font-normal transition-colors hover:bg-accent hover:text-accent-foreground [&_svg]:!size-3.5";

interface ContextMenuProps
	extends Pick<
		HTMLAttributes<HTMLDivElement>,
		"onContextMenu" | "onKeyDown" | "onPointerDown"
	> {
	children: ReactNode;
	className?: string;
	dataTestId?: string;
	innerRef?: Ref<HTMLDivElement>;
	portal?: boolean;
	style?: CSSProperties;
}

export function ContextMenu({
	children,
	className = "",
	dataTestId,
	innerRef,
	onContextMenu,
	onKeyDown,
	onPointerDown,
	portal = true,
	style,
}: ContextMenuProps) {
	const menu = (
		<div
			ref={innerRef}
			className={`${surfaceClassName} ${className}`.trim()}
			data-context-menu-shell="true"
			data-testid={dataTestId}
			onContextMenu={onContextMenu}
			onKeyDown={onKeyDown}
			onPointerDown={onPointerDown}
			role="menu"
			style={{ width: "max-content", ...style }}
		>
			{children}
		</div>
	);
	return portal ? createPortal(menu, document.body) : menu;
}

interface ContextMenuItemProps {
	children: ReactNode;
	destructive?: boolean;
	onClick: () => void;
	role?: "menuitem";
	testId?: string;
}

export function ContextMenuItem({
	children,
	destructive = false,
	onClick,
	role,
	testId,
}: ContextMenuItemProps) {
	return (
		<Button
			className={`${itemClassName}${destructive ? " text-[var(--accent-red)] hover:text-[var(--accent-red)]" : ""}`}
			data-testid={testId}
			onClick={onClick}
			role={role}
			type="button"
			variant="ghost"
		>
			{children}
		</Button>
	);
}

export function ContextMenuSeparator() {
	return <hr className="my-1 h-px shrink-0 border-0 bg-border" />;
}

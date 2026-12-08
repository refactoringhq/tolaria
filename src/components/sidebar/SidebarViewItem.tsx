import { WarningCircle } from "@phosphor-icons/react";
import { type ButtonHTMLAttributes, useMemo } from "react";
import { cn } from "@/lib/utils";
import { type AppLocale, translate } from "../../lib/i18n";
import type { VaultEntry, ViewDefinition, ViewFile } from "../../types";
import { baseViewWarningDetails, isReadOnlyView } from "../../utils/baseViews";
import { filterEntriesForViewFile } from "../../utils/noteListHelpers";
import {
	SIDEBAR_COUNT_PILL_IDLE_CLASS,
	SidebarCountPill,
} from "../SidebarParts";
import {
	ViewContextMenu,
	ViewCustomizePanel,
	ViewRenameInput,
} from "./SidebarViewActions";
import { SidebarViewIcon } from "./SidebarViewIcon";
import {
	SIDEBAR_COUNT_ACTIVE_CLASS,
	SIDEBAR_COUNT_HOVER_CLASS,
	SIDEBAR_ITEM_HOVER_CLASS,
	SIDEBAR_ITEM_PADDING,
	type SidebarItemStyle,
} from "./sidebarStyles";
import { useSidebarViewItemInteractions } from "./useSidebarViewItemInteractions";
import { resolveViewAccent, type ViewAccent } from "./viewAccent";

interface SidebarViewItemProps {
	view: ViewFile;
	isActive: boolean;
	onSelect: () => void;
	onEditView?: (filename: string, rootPath?: string) => void;
	onDeleteView?: (filename: string, rootPath?: string) => void;
	onUpdateViewDefinition?: (
		filename: string,
		patch: Partial<ViewDefinition>,
		rootPath?: string,
	) => void;
	onPinView?: (filename: string, rootPath?: string) => void;
	dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>;
	entries: VaultEntry[];
	locale?: AppLocale;
}

type SidebarViewInteractions = ReturnType<
	typeof useSidebarViewItemInteractions
>;

interface SidebarViewRowProps {
	view: ViewFile;
	isActive: boolean;
	onSelect: () => void;
	dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>;
	count: number;
	locale: AppLocale;
	accent: ViewAccent | null;
	rowRef: SidebarViewInteractions["rowRef"];
	isRenaming: boolean;
	setIsRenaming: SidebarViewInteractions["setIsRenaming"];
	handleRenameSubmit: SidebarViewInteractions["handleRenameSubmit"];
	handleContextMenu: SidebarViewInteractions["handleContextMenu"];
	startRename: SidebarViewInteractions["startRename"];
	handleRowKeyDown: SidebarViewInteractions["handleRowKeyDown"];
}

interface SidebarViewMenusProps {
	view: ViewFile;
	locale: AppLocale;
	onEditView?: SidebarViewItemProps["onEditView"];
	onDeleteView?: SidebarViewItemProps["onDeleteView"];
	onUpdateViewDefinition?: SidebarViewItemProps["onUpdateViewDefinition"];
	onPinView?: SidebarViewItemProps["onPinView"];
	contextMenuPos: SidebarViewInteractions["contextMenuPos"];
	contextMenuRef: SidebarViewInteractions["contextMenuRef"];
	customizePos: SidebarViewInteractions["customizePos"];
	customizeRef: SidebarViewInteractions["customizeRef"];
	closeCustomize: SidebarViewInteractions["closeCustomize"];
	handleCustomize: SidebarViewInteractions["handleCustomize"];
	handleDelete: SidebarViewInteractions["handleDelete"];
	handleEdit: SidebarViewInteractions["handleEdit"];
}

function getViewRowStyle(showCount: boolean): SidebarItemStyle {
	return {
		padding: showCount
			? SIDEBAR_ITEM_PADDING.withCount
			: SIDEBAR_ITEM_PADDING.regular,
		borderRadius: "var(--radius-xl)",
	};
}

function ViewCountChip({
	count,
	isActive,
}: {
	count: number;
	isActive: boolean;
}) {
	if (count <= 0) return null;
	return (
		<SidebarCountPill
			count={count}
			className={cn(
				isActive ? SIDEBAR_COUNT_ACTIVE_CLASS : SIDEBAR_COUNT_PILL_IDLE_CLASS,
				SIDEBAR_COUNT_HOVER_CLASS,
			)}
			testId="view-count-chip"
		/>
	);
}

type ViewWriteHandlers = Pick<
	SidebarViewItemProps,
	"onEditView" | "onDeleteView" | "onUpdateViewDefinition"
>;

/** `.base` Views are read-only, so their rows offer no edit, rename, customize or delete. */
function writableViewHandlers(
	view: ViewFile,
	handlers: ViewWriteHandlers,
): ViewWriteHandlers {
	return isReadOnlyView(view) ? {} : handlers;
}

function ViewWarningIcon({
	view,
	locale,
}: {
	view: ViewFile;
	locale: AppLocale;
}) {
	const details = baseViewWarningDetails(view);
	if (details === null) return null;
	const label = translate(locale, "sidebar.view.baseWarning", { details });
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className="shrink-0 text-[var(--accent-orange)]"
			data-testid="view-warning"
		>
			<WarningCircle size={14} weight="fill" />
		</span>
	);
}

function bindRowRef(rowRef: SidebarViewRowProps["rowRef"]) {
	return (node: HTMLElement | null) => {
		rowRef.current = node;
	};
}

function viewRowClassName(isActive: boolean) {
	return cn(
		"group/sidebar-row flex cursor-pointer select-none items-center gap-2 rounded text-foreground transition-colors",
		isActive
			? "bg-[var(--sidebar-item-highlight)] shadow-[var(--shadow-sidebar)]"
			: "bg-transparent",
		SIDEBAR_ITEM_HOVER_CLASS,
	);
}

function SidebarViewRenameRow(options: SidebarViewRowProps) {
	const { view, isActive, accent, rowRef, setIsRenaming, handleRenameSubmit } =
		options;
	return (
		<div
			ref={bindRowRef(rowRef)}
			className={viewRowClassName(isActive)}
			style={getViewRowStyle(options.count > 0)}
		>
			<SidebarViewIcon
				icon={view.definition.icon}
				accent={accent}
				filled={isActive}
			/>
			<ViewRenameInput
				initialValue={view.definition.name}
				locale={options.locale}
				onCancel={() => setIsRenaming(false)}
				onSubmit={handleRenameSubmit}
			/>
		</div>
	);
}

function SidebarViewButtonRow(options: SidebarViewRowProps) {
	const { view, isActive, count, locale, accent, rowRef } = options;
	return (
		<button
			ref={bindRowRef(rowRef)}
			type="button"
			className={`${viewRowClassName(isActive)} w-full border-0 text-left`}
			style={getViewRowStyle(count > 0)}
			{...options.dragHandleProps}
			onClick={options.onSelect}
			onContextMenu={options.handleContextMenu}
			onDoubleClick={options.startRename}
			onKeyDown={options.handleRowKeyDown}
		>
			<SidebarViewIcon
				icon={view.definition.icon}
				accent={accent}
				filled={isActive}
			/>
			<span className="min-w-0 flex-1 truncate text-[13px] font-medium">
				{view.definition.name}
			</span>
			<ViewWarningIcon view={view} locale={locale} />
			<ViewCountChip count={count} isActive={isActive} />
		</button>
	);
}

function SidebarViewRowAsHtml(options: SidebarViewRowProps) {
	if (options.isRenaming) return <SidebarViewRenameRow {...options} />;
	return <SidebarViewButtonRow {...options} />;
}

function SidebarViewMenus(options: SidebarViewMenusProps) {
	const {
		view,
		locale,
		onEditView,
		onDeleteView,
		onUpdateViewDefinition,
		contextMenuPos,
		contextMenuRef,
		customizePos,
		customizeRef,
		closeCustomize,
		handleCustomize,
		handleDelete,
		handleEdit,
		onPinView,
	} = options;
	return (
		<>
			<ViewContextMenu
				pos={contextMenuPos}
				canCustomize={!!onUpdateViewDefinition}
				canDelete={!!onDeleteView}
				canEdit={!!onEditView}
				canPin={!!onPinView}
				innerRef={contextMenuRef}
				locale={locale}
				onCustomize={handleCustomize}
				onDelete={handleDelete}
				onEdit={handleEdit}
				onPin={() => {
					const rootPath = view.rootPath ?? view.workspace?.path;
					if (rootPath) onPinView?.(view.filename, rootPath);
					else onPinView?.(view.filename);
				}}
			/>
			<ViewCustomizePanel
				pos={customizePos}
				view={view}
				innerRef={customizeRef}
				locale={locale}
				onClose={closeCustomize}
				onUpdateViewDefinition={onUpdateViewDefinition}
			/>
		</>
	);
}

export function SidebarViewItem(options: SidebarViewItemProps) {
	const {
		view,
		isActive,
		onSelect,
		onPinView,
		dragHandleProps,
		entries,
		locale = "en",
	} = options;
	const writeHandlers = writableViewHandlers(view, options);
	const count = useMemo(
		() => filterEntriesForViewFile(entries, view).length,
		[entries, view],
	);
	const accent = resolveViewAccent(view.definition.color);
	const interactions = useSidebarViewItemInteractions({
		view,
		onSelect,
		onPinView,
		...writeHandlers,
	});

	return (
		<div className="relative">
			<SidebarViewRowAsHtml
				{...interactions}
				{...{
					view,
					isActive,
					onSelect,
					dragHandleProps,
					count,
					locale,
					accent,
				}}
			/>
			<SidebarViewMenus
				{...interactions}
				{...writeHandlers}
				{...{ view, locale, onPinView }}
			/>
		</div>
	);
}

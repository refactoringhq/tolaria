import {
	Palette,
	PencilSimple,
	PushPinSimple,
	Trash,
} from "@phosphor-icons/react";
import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { Input } from "@/components/ui/input";
import { type AppLocale, translate } from "../../lib/i18n";
import type { ViewDefinition, ViewFile } from "../../types";
import {
	ContextMenu,
	ContextMenuItem,
	ContextMenuSeparator,
} from "../ContextMenu";
import { getContextMenuPositionStyle } from "../contextMenuPosition";
import { TypeCustomizePopover } from "../TypeCustomizePopover";
import { useSidebarInlineRenameInput } from "./sidebarHooks";

export interface MenuPosition {
	x: number;
	y: number;
}

export type ViewDefinitionPatchHandler = (
	filename: string,
	patch: Partial<ViewDefinition>,
	rootPath?: string,
) => void;

function updateViewDefinition(
	view: ViewFile,
	patch: Partial<ViewDefinition>,
	onUpdateViewDefinition: ViewDefinitionPatchHandler,
) {
	if (view.rootPath)
		onUpdateViewDefinition(view.filename, patch, view.rootPath);
	else onUpdateViewDefinition(view.filename, patch);
}

export function ViewRenameInput({
	initialValue,
	locale,
	onCancel,
	onSubmit,
}: {
	initialValue: string;
	locale: AppLocale;
	onCancel: () => void;
	onSubmit: (value: string) => void;
}) {
	const { handleKeyDown, inputRef, setValue, submitValue, value } =
		useSidebarInlineRenameInput({
			initialValue,
			onCancel,
			onSubmit: (value) => {
				onSubmit(value);
				return true;
			},
		});

	return (
		<Input
			ref={inputRef}
			aria-label={translate(locale, "sidebar.view.name")}
			className="h-6 min-w-0 flex-1 rounded border-primary bg-background px-1.5 py-0 text-[13px] font-medium"
			value={value}
			onBlur={() => {
				void submitValue();
			}}
			onChange={(event) => setValue(event.target.value)}
			onClick={(event) => event.stopPropagation()}
			onDoubleClick={(event) => event.stopPropagation()}
			onKeyDown={handleKeyDown}
		/>
	);
}

export function ViewContextMenu(options: {
	pos: MenuPosition | null;
	canCustomize: boolean;
	canDelete: boolean;
	canEdit: boolean;
	canPin: boolean;
	locale: AppLocale;
	innerRef: RefObject<HTMLDivElement | null>;
	onCustomize: () => void;
	onDelete: () => void;
	onEdit: () => void;
	onPin: () => void;
}) {
	const { pos, innerRef } = options;
	if (!pos) return null;

	return (
		<ContextMenu
			innerRef={innerRef}
			style={getContextMenuPositionStyle(pos)}
			dataTestId="sidebar-view-context-menu"
		>
			<ViewContextMenuItems options={options} />
		</ContextMenu>
	);
}

function ViewContextMenuItems({
	options,
}: {
	options: Parameters<typeof ViewContextMenu>[0];
}) {
	const {
		canEdit,
		canPin,
		canCustomize,
		canDelete,
		locale,
		onEdit,
		onPin,
		onCustomize,
		onDelete,
	} = options;
	return (
		<>
			{canEdit && (
				<ContextMenuItem onClick={onEdit}>
					<PencilSimple size={14} />
					{translate(locale, "sidebar.action.editView")}
				</ContextMenuItem>
			)}
			{canPin && (
				<ContextMenuItem onClick={onPin}>
					<PushPinSimple size={14} />
					{translate(locale, "sidebar.action.pinView")}
				</ContextMenuItem>
			)}
			{canCustomize && (
				<ContextMenuItem onClick={onCustomize}>
					<Palette size={14} />
					{translate(locale, "sidebar.action.customizeIconColor")}
				</ContextMenuItem>
			)}
			{canDelete && (
				<>
					<ContextMenuSeparator />
					<ContextMenuItem destructive onClick={onDelete}>
						<Trash size={14} />
						{translate(locale, "sidebar.action.deleteView")}
					</ContextMenuItem>
				</>
			)}
		</>
	);
}

export function ViewCustomizePanel({
	pos,
	view,
	locale,
	innerRef,
	onClose,
	onUpdateViewDefinition,
}: {
	pos: MenuPosition | null;
	view: ViewFile;
	locale: AppLocale;
	innerRef: RefObject<HTMLDivElement | null>;
	onClose: () => void;
	onUpdateViewDefinition?: ViewDefinitionPatchHandler;
}) {
	if (!pos || !onUpdateViewDefinition) return null;

	return createPortal(
		<div
			ref={innerRef}
			className="fixed z-50"
			style={getContextMenuPositionStyle(pos)}
		>
			<TypeCustomizePopover
				currentIcon={view.definition.icon}
				currentColor={view.definition.color}
				currentTemplate={null}
				onChangeIcon={(icon) =>
					updateViewDefinition(view, { icon }, onUpdateViewDefinition)
				}
				onChangeColor={(color) =>
					updateViewDefinition(view, { color }, onUpdateViewDefinition)
				}
				onChangeTemplate={() => {}}
				onClose={onClose}
				showTemplate={false}
				locale={locale}
			/>
		</div>,
		document.body,
	);
}

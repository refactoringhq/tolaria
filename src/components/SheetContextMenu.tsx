import { type AppLocale, translate } from "../lib/i18n";
import type { SheetContextMenuState } from "../utils/sheetContextMenuState";
import {
	ContextMenu,
	ContextMenuItem,
	ContextMenuSeparator,
} from "./ContextMenu";

interface SheetContextMenuProps {
	locale: AppLocale;
	state: SheetContextMenuState;
	onBold: () => void;
	onClearFormatting: () => void;
	onClose: () => void;
	onDeleteColumn: () => void;
	onDeleteRow: () => void;
	onDecreaseDecimals: () => void;
	onFreezeColumns: () => void;
	onFreezeRows: () => void;
	onIncreaseDecimals: () => void;
	onInsertColumnLeft: () => void;
	onInsertColumnRight: () => void;
	onInsertRowAbove: () => void;
	onInsertRowBelow: () => void;
	onItalic: () => void;
	onNumberFormat(format: string): void;
	onToggleWrapText: () => void;
	onUnfreezeColumns: () => void;
	onUnfreezeRows: () => void;
}

export function SheetContextMenu(options: SheetContextMenuProps) {
	const { onClose, state } = options;
	return (
		<ContextMenu
			className="sheet-context-menu !max-h-[min(360px,calc(100%-16px))] !overflow-y-auto"
			portal={false}
			onContextMenu={(event) => {
				event.preventDefault();
				event.stopPropagation();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") onClose();
			}}
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			style={{ left: state.left, position: "absolute", top: state.top }}
		>
			<SheetStructureGroups options={options} />
			<SheetFormattingGroups options={options} />
		</ContextMenu>
	);
}

function SheetStructureGroups({ options }: { options: SheetContextMenuProps }) {
	return (
		<>
			<SheetInsertAndDeleteActions options={options} />
			<ContextMenuSeparator />
			<SheetFreezeActions options={options} />
		</>
	);
}

function SheetInsertAndDeleteActions({
	options,
}: {
	options: SheetContextMenuProps;
}) {
	const {
		locale,
		state,
		onDeleteColumn,
		onDeleteRow,
		onInsertColumnLeft,
		onInsertColumnRight,
		onInsertRowAbove,
		onInsertRowBelow,
	} = options;
	return (
		<div className="flex flex-col">
			<ContextMenuItem role="menuitem" onClick={onInsertRowAbove}>
				{translate(locale, "editor.sheet.context.insertRowAbove")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onInsertRowBelow}>
				{translate(locale, "editor.sheet.context.insertRowBelow")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onInsertColumnLeft}>
				{translate(locale, "editor.sheet.context.insertColumnLeft")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onInsertColumnRight}>
				{translate(locale, "editor.sheet.context.insertColumnRight")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" destructive onClick={onDeleteRow}>
				{translate(locale, "editor.sheet.context.deleteRow", {
					row: String(state.row),
				})}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" destructive onClick={onDeleteColumn}>
				{translate(locale, "editor.sheet.context.deleteColumn", {
					column: state.columnName,
				})}
			</ContextMenuItem>
		</div>
	);
}

function SheetFreezeActions({ options }: { options: SheetContextMenuProps }) {
	const {
		locale,
		state,
		onFreezeRows,
		onFreezeColumns,
		onUnfreezeRows,
		onUnfreezeColumns,
	} = options;
	return (
		<div className="flex flex-col">
			<ContextMenuItem role="menuitem" onClick={onFreezeRows}>
				{translate(locale, "editor.sheet.context.freezeRows", {
					row: String(state.row),
				})}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onFreezeColumns}>
				{translate(locale, "editor.sheet.context.freezeColumns", {
					column: state.columnName,
				})}
			</ContextMenuItem>
			{state.frozenRows > 0 && (
				<ContextMenuItem role="menuitem" onClick={onUnfreezeRows}>
					{translate(locale, "editor.sheet.context.unfreezeRows")}
				</ContextMenuItem>
			)}
			{state.frozenColumns > 0 && (
				<ContextMenuItem role="menuitem" onClick={onUnfreezeColumns}>
					{translate(locale, "editor.sheet.context.unfreezeColumns")}
				</ContextMenuItem>
			)}
		</div>
	);
}

function SheetFormattingGroups({
	options,
}: {
	options: SheetContextMenuProps;
}) {
	return (
		<>
			<ContextMenuSeparator />
			<SheetNumberFormatActions options={options} />
			<ContextMenuSeparator />
			<SheetDecimalActions options={options} />
			<ContextMenuSeparator />
			<SheetTextFormattingActions options={options} />
		</>
	);
}

function SheetNumberFormatActions({
	options,
}: {
	options: SheetContextMenuProps;
}) {
	const { locale, onNumberFormat } = options;
	const numberFormats = [
		["general", "editor.sheet.context.auto"],
		["#,##0.00", "editor.sheet.context.number"],
		["0.00%", "editor.sheet.context.percentage"],
		['"$"#,##0.00', "editor.sheet.context.currencyUsd"],
		['"\u20ac"#,##0.00', "editor.sheet.context.currencyEur"],
	] as const;
	return (
		<div className="flex flex-col">
			{numberFormats.map(([format, key]) => (
				<ContextMenuItem
					key={format}
					role="menuitem"
					onClick={() => {
						onNumberFormat(format);
					}}
				>
					{translate(locale, key)}
				</ContextMenuItem>
			))}
		</div>
	);
}

function SheetDecimalActions({ options }: { options: SheetContextMenuProps }) {
	const { locale, onDecreaseDecimals, onIncreaseDecimals } = options;
	return (
		<div className="flex flex-col">
			<ContextMenuItem role="menuitem" onClick={onDecreaseDecimals}>
				{translate(locale, "editor.sheet.context.decreaseDecimals")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onIncreaseDecimals}>
				{translate(locale, "editor.sheet.context.increaseDecimals")}
			</ContextMenuItem>
		</div>
	);
}

function SheetTextFormattingActions({
	options,
}: {
	options: SheetContextMenuProps;
}) {
	const {
		locale,
		state,
		onBold,
		onItalic,
		onToggleWrapText,
		onClearFormatting,
	} = options;
	return (
		<div className="flex flex-col">
			<ContextMenuItem role="menuitem" onClick={onBold}>
				{translate(locale, "editor.sheet.context.bold")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onItalic}>
				{translate(locale, "editor.sheet.context.italic")}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onToggleWrapText}>
				{translate(
					locale,
					state.isWrapped
						? "editor.sheet.context.unwrapText"
						: "editor.sheet.context.wrapText",
				)}
			</ContextMenuItem>
			<ContextMenuItem role="menuitem" onClick={onClearFormatting}>
				{translate(locale, "editor.sheet.context.clearFormatting")}
			</ContextMenuItem>
		</div>
	);
}

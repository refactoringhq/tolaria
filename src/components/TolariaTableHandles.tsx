import { TableHandlesExtension } from "@blocknote/core/extensions";
import {
	AddButton,
	DeleteButton,
	TableHandle,
	TableHandleMenu,
	type TableHandleMenuProps,
	type TableHandleProps,
	TableHandlesController,
	useBlockNoteEditor,
	useComponentsContext,
	useExtensionState,
} from "@blocknote/react";
import { useCallback } from "react";
import { type AppLocale, type TranslationKey, translate } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import type { TableColumnAlignment } from "../utils/markdownTableAlignment";
import {
	alignTableColumn,
	canMoveTableColumn,
	isPlainTableGrid,
	moveTableColumn,
	type TableColumnDirection,
	type TableColumnTarget,
	type TableContentLike,
	tableColumnAlignment,
} from "../utils/tableColumnOperations";
import { isWebBuild } from "../utils/webBuild";

type LocaleProps = { locale: AppLocale };
type TableBlockRef = { id: string; type: string; content: unknown };

const ALIGNMENT_ITEMS: Array<{
	alignment: TableColumnAlignment;
	label: TranslationKey;
}> = [
	{ alignment: "left", label: "editor.table.alignColumnLeft" },
	{ alignment: "center", label: "editor.table.alignColumnCenter" },
	{ alignment: "right", label: "editor.table.alignColumnRight" },
];

const MOVE_ITEMS: Array<{
	direction: TableColumnDirection;
	label: TranslationKey;
}> = [
	{ direction: "left", label: "editor.table.moveColumnLeft" },
	{ direction: "right", label: "editor.table.moveColumnRight" },
];

function useColumnTarget(): {
	block: TableBlockRef;
	target: TableColumnTarget;
} | null {
	const state = useExtensionState(TableHandlesExtension);
	const block = state?.block as TableBlockRef | undefined;
	const column = state?.colIndex;
	if (block?.type !== "table" || column === undefined) return null;
	const content = block.content as TableContentLike;
	return isPlainTableGrid(content) && !isWebBuild()
		? { block, target: { content, column } }
		: null;
}

function useUpdateTable(block: TableBlockRef | undefined) {
	const editor = useBlockNoteEditor();
	return useCallback(
		(content: TableContentLike | null) => {
			if (!block || !content) return;
			editor.updateBlock(block.id, { type: "table", content } as never);
			editor.setTextCursorPosition(block.id);
		},
		[block, editor],
	);
}

function TableColumnItems({ locale }: LocaleProps) {
	const Components = useComponentsContext();
	const column = useColumnTarget();
	const updateTable = useUpdateTable(column?.block);
	if (!Components || !column) return null;

	const { target } = column;
	const current = tableColumnAlignment(target);
	const align = (alignment: TableColumnAlignment) => {
		updateTable(alignTableColumn(target, alignment));
		trackEvent("editor_table_column_aligned", { alignment });
	};
	const move = (direction: TableColumnDirection) => {
		updateTable(moveTableColumn(target, direction));
		trackEvent("editor_table_column_moved", { direction });
	};

	return (
		<>
			<Components.Generic.Menu.Divider />
			{ALIGNMENT_ITEMS.map(({ alignment, label }) => (
				<Components.Generic.Menu.Item
					key={alignment}
					checked={current === alignment}
					onClick={() => align(alignment)}
				>
					{translate(locale, label)}
				</Components.Generic.Menu.Item>
			))}
			<Components.Generic.Menu.Divider />
			{MOVE_ITEMS.filter(({ direction }) =>
				canMoveTableColumn(target, direction),
			).map(({ direction, label }) => (
				<Components.Generic.Menu.Item
					key={direction}
					onClick={() => move(direction)}
				>
					{translate(locale, label)}
				</Components.Generic.Menu.Item>
			))}
		</>
	);
}

/** Column menu: BlockNote's add/delete items plus Markdown alignment and column moves. */
export function TolariaTableHandleMenu({
	locale,
	orientation = "row",
}: LocaleProps & Partial<TableHandleMenuProps>) {
	if (orientation === "row") return <TableHandleMenu orientation="row" />;
	return (
		<TableHandleMenu orientation="column">
			<DeleteButton orientation="column" />
			<AddButton orientation="column" side="left" />
			<AddButton orientation="column" side="right" />
			<TableColumnItems locale={locale} />
		</TableHandleMenu>
	);
}

export function TolariaTableHandlesController({ locale }: LocaleProps) {
	const tableHandleMenu = useCallback(
		(props: Partial<TableHandleMenuProps>) => (
			<TolariaTableHandleMenu {...props} locale={locale} />
		),
		[locale],
	);
	const tableHandle = useCallback(
		(props: TableHandleProps) => (
			<TableHandle {...props} tableHandleMenu={tableHandleMenu} />
		),
		[tableHandleMenu],
	);
	return <TableHandlesController tableHandle={tableHandle} />;
}

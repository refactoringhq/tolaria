import {
	type SuggestionMenuProps,
	useBlockNoteEditor,
	useComponentsContext,
	useDictionary,
} from "@blocknote/react";
import {
	type Dispatch,
	type MutableRefObject,
	type SetStateAction,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import type { TolariaSlashMenuItem } from "./tolariaEditorFormattingConfig";
import { Button } from "./ui/button";

interface OpenSubmenu {
	key: string;
	left: number;
	top: number;
}

type SubmenuKeyboardAction =
	| { kind: "close" }
	| { kind: "move"; delta: number }
	| { kind: "open" }
	| { kind: "select" };

function stopMenuKeyboardEvent(event: KeyboardEvent) {
	event.preventDefault();
	event.stopImmediatePropagation();
}

function nextWrappedIndex(
	index: number,
	delta: number,
	length: number,
): number {
	return (index + delta + length) % length;
}

function openSubmenuAction(
	key: string,
	canOpen: boolean,
): SubmenuKeyboardAction | null {
	return key === "ArrowRight" && canOpen ? { kind: "open" } : null;
}

function closeSubmenuAction(key: string): SubmenuKeyboardAction | null {
	return ["ArrowLeft", "Escape"].includes(key) ? { kind: "close" } : null;
}

function moveSubmenuAction(key: string): SubmenuKeyboardAction | null {
	if (key === "ArrowDown") return { delta: 1, kind: "move" };
	return key === "ArrowUp" ? { delta: -1, kind: "move" } : null;
}

function selectSubmenuAction(key: string): SubmenuKeyboardAction | null {
	return key === "Enter" ? { kind: "select" } : null;
}

function submenuForKey(items: TolariaSlashMenuItem[], key?: string) {
	return items.find((item) => item.key === key)?.submenuItems ?? [];
}

function submenuKeyboardAction({
	canOpen,
	isOpen,
	key,
}: {
	canOpen: boolean;
	isOpen: boolean;
	key: string;
}): SubmenuKeyboardAction | null {
	const openAction = openSubmenuAction(key, canOpen);
	if (openAction) return openAction;
	if (!isOpen) return null;
	return (
		[
			closeSubmenuAction(key),
			moveSubmenuAction(key),
			selectSubmenuAction(key),
		].find((action) => action !== null) ?? null
	);
}

function applySubmenuKeyboardAction(options: {
	action: SubmenuKeyboardAction;
	onItemClick: SuggestionMenuProps<TolariaSlashMenuItem>["onItemClick"];
	openItemSubmenu: (item: TolariaSlashMenuItem) => void;
	selectedItem?: TolariaSlashMenuItem;
	setOpenSubmenu: Dispatch<SetStateAction<OpenSubmenu | null>>;
	setSubmenuIndex: Dispatch<SetStateAction<number>>;
	submenuIndex: number;
	submenuItems: TolariaSlashMenuItem[];
}) {
	const {
		action,
		onItemClick,
		openItemSubmenu,
		selectedItem,
		setOpenSubmenu,
		setSubmenuIndex,
		submenuIndex,
		submenuItems,
	} = options;
	switch (action.kind) {
		case "close":
			setOpenSubmenu(null);
			break;
		case "move":
			setSubmenuIndex((current) =>
				nextWrappedIndex(current, action.delta, submenuItems.length),
			);
			break;
		case "open":
			if (selectedItem) openItemSubmenu(selectedItem);
			break;
		case "select": {
			const submenuItem = submenuItems.at(submenuIndex);
			if (submenuItem) onItemClick?.(submenuItem);
			setOpenSubmenu(null);
			break;
		}
	}
}

type SlashMenuProps = SuggestionMenuProps<TolariaSlashMenuItem>;
type SlashMenuComponents = NonNullable<ReturnType<typeof useComponentsContext>>;
type ItemElements = MutableRefObject<Map<string, Element>>;

function useSlashSubmenuState(items: TolariaSlashMenuItem[]) {
	const itemElements = useRef(new Map<string, Element>());
	const [openSubmenu, setOpenSubmenu] = useState<OpenSubmenu | null>(null);
	const [submenuIndex, setSubmenuIndex] = useState(0);
	const submenuItems = submenuForKey(items, openSubmenu?.key);

	const openItemSubmenu = useCallback((item: TolariaSlashMenuItem) => {
		if (!item.submenuItems?.length) {
			setOpenSubmenu(null);
			return;
		}
		const bounds = itemElements.current.get(item.key)?.getBoundingClientRect();
		if (!bounds) return;
		setSubmenuIndex(0);
		setOpenSubmenu({ key: item.key, left: bounds.right + 4, top: bounds.top });
	}, []);

	return {
		itemElements,
		openSubmenu,
		setOpenSubmenu,
		submenuIndex,
		setSubmenuIndex,
		submenuItems,
		openItemSubmenu,
	};
}

type SlashSubmenuState = ReturnType<typeof useSlashSubmenuState>;
type SlashSubmenuKeyboardState = Omit<SlashSubmenuState, "itemElements">;

interface SlashSubmenuKeyboardOptions {
	items: TolariaSlashMenuItem[];
	onItemClick: SlashMenuProps["onItemClick"];
	selectedIndex: SlashMenuProps["selectedIndex"];
	state: SlashSubmenuKeyboardState;
}

function handleSlashSubmenuKeyDown(
	event: KeyboardEvent,
	options: SlashSubmenuKeyboardOptions,
) {
	const { items, onItemClick, selectedIndex, state } = options;
	const selectedItem =
		selectedIndex === undefined ? undefined : items.at(selectedIndex);
	const action = submenuKeyboardAction({
		canOpen: Boolean(selectedItem?.submenuItems?.length),
		isOpen: Boolean(state.openSubmenu && state.submenuItems.length > 0),
		key: event.key,
	});
	if (!action) return;

	stopMenuKeyboardEvent(event);
	applySubmenuKeyboardAction({ ...state, action, onItemClick, selectedItem });
}

function useSlashSubmenuKeyboard(options: SlashSubmenuKeyboardOptions) {
	const editor = useBlockNoteEditor();
	const { items, onItemClick, selectedIndex, state } = options;
	const {
		openItemSubmenu,
		openSubmenu,
		setOpenSubmenu,
		setSubmenuIndex,
		submenuIndex,
		submenuItems,
	} = state;

	useLayoutEffect(() => {
		const element = editor.domElement;
		const keyboardOptions = {
			items,
			onItemClick,
			selectedIndex,
			state: {
				openItemSubmenu,
				openSubmenu,
				setOpenSubmenu,
				setSubmenuIndex,
				submenuIndex,
				submenuItems,
			},
		};
		const handleKeyDown = (event: KeyboardEvent) =>
			handleSlashSubmenuKeyDown(event, keyboardOptions);

		element?.addEventListener("keydown", handleKeyDown, true);
		return () => element?.removeEventListener("keydown", handleKeyDown, true);
	}, [
		editor.domElement,
		items,
		onItemClick,
		openItemSubmenu,
		openSubmenu,
		selectedIndex,
		setOpenSubmenu,
		setSubmenuIndex,
		submenuIndex,
		submenuItems,
	]);
}

interface SlashMenuItemRowProps {
	Components: SlashMenuComponents;
	index: number;
	item: TolariaSlashMenuItem;
	itemElements: ItemElements;
	onItemClick: SlashMenuProps["onItemClick"];
	openItemSubmenu: (item: TolariaSlashMenuItem) => void;
	selectedIndex: SlashMenuProps["selectedIndex"];
}

function SlashMenuItemRow({
	Components,
	index,
	item,
	itemElements,
	onItemClick,
	openItemSubmenu,
	selectedIndex,
}: SlashMenuItemRowProps) {
	return (
		<div
			onMouseEnter={() => {
				openItemSubmenu(item);
			}}
			ref={(element) => {
				if (element) itemElements.current.set(item.key, element);
				else itemElements.current.delete(item.key);
			}}
			role="menuitem"
			tabIndex={-1}
		>
			<Components.SuggestionMenu.Item
				className="bn-suggestion-menu-item"
				id={`bn-suggestion-menu-item-${index}`}
				isSelected={index === selectedIndex}
				item={item}
				onClick={() => {
					if (item.submenuItems?.length) openItemSubmenu(item);
					else onItemClick?.(item);
				}}
			/>
		</div>
	);
}

interface SlashMenuItemListOptions {
	Components: SlashMenuComponents;
	items: TolariaSlashMenuItem[];
	itemElements: ItemElements;
	onItemClick: SlashMenuProps["onItemClick"];
	openItemSubmenu: (item: TolariaSlashMenuItem) => void;
	selectedIndex: SlashMenuProps["selectedIndex"];
}

function renderSlashMenuItems(options: SlashMenuItemListOptions) {
	const { Components, items } = options;
	return items.flatMap((item, index) => {
		const nodes = [];
		if (item.group !== items[index - 1]?.group) {
			nodes.push(
				<Components.SuggestionMenu.Label
					className="bn-suggestion-menu-label"
					key={`group-${item.group}`}
				>
					{item.group}
				</Components.SuggestionMenu.Label>,
			);
		}
		nodes.push(
			<SlashMenuItemRow
				{...options}
				index={index}
				item={item}
				key={item.key}
			/>,
		);
		return nodes;
	});
}

interface SlashSubmenuPortalProps {
	items: TolariaSlashMenuItem[];
	onItemClick: SlashMenuProps["onItemClick"];
	state: SlashSubmenuState;
}

function SlashSubmenuPortal({
	items,
	onItemClick,
	state,
}: SlashSubmenuPortalProps) {
	const { openSubmenu, submenuItems, submenuIndex, setSubmenuIndex } = state;
	if (!openSubmenu || submenuItems.length === 0) return null;
	return createPortal(
		<div
			aria-label={items.find((item) => item.key === openSubmenu.key)?.title}
			className="tolaria-slash-menu__submenu"
			role="menu"
			style={{ left: openSubmenu.left, top: openSubmenu.top }}
		>
			{submenuItems.map((item, index) => (
				<Button
					aria-selected={index === submenuIndex}
					className="tolaria-slash-menu__submenu-item"
					key={item.key}
					onClick={() => onItemClick?.(item)}
					onMouseDown={(event) => {
						event.preventDefault();
					}}
					onMouseEnter={() => {
						setSubmenuIndex(index);
					}}
					role="menuitem"
					size="sm"
					type="button"
					variant="ghost"
				>
					{item.icon}
					<span>{item.title}</span>
				</Button>
			))}
		</div>,
		document.body,
	);
}

export function TolariaSlashMenu({
	items,
	loadingState,
	onItemClick,
	selectedIndex,
}: SlashMenuProps) {
	const Components = useComponentsContext();
	const dictionary = useDictionary();
	const state = useSlashSubmenuState(items);
	useSlashSubmenuKeyboard({ items, onItemClick, selectedIndex, state });

	if (!Components) return null;

	const renderedItems = renderSlashMenuItems({
		Components,
		items,
		itemElements: state.itemElements,
		onItemClick,
		openItemSubmenu: state.openItemSubmenu,
		selectedIndex,
	});
	const showEmpty =
		renderedItems.length === 0 && loadingState !== "loading-initial";

	return (
		<>
			<Components.SuggestionMenu.Root
				id="bn-suggestion-menu"
				className="bn-suggestion-menu tolaria-slash-menu"
			>
				{renderedItems}
				{showEmpty && (
					<Components.SuggestionMenu.EmptyItem className="bn-suggestion-menu-item">
						{dictionary.suggestion_menu.no_items_title}
					</Components.SuggestionMenu.EmptyItem>
				)}
				{loadingState === "loaded" ? null : (
					<Components.SuggestionMenu.Loader className="bn-suggestion-menu-loader" />
				)}
			</Components.SuggestionMenu.Root>
			<SlashSubmenuPortal
				items={items}
				onItemClick={onItemClick}
				state={state}
			/>
		</>
	);
}

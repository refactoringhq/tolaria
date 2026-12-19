import { CaretDown, CaretRight, CaretUp, X } from "@phosphor-icons/react";
import {
	type ChangeEvent,
	type KeyboardEvent,
	type RefObject,
	useEffect,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AppLocale, translate } from "../lib/i18n";
import { hasCommandModifier } from "../utils/commandModifier";
import { isMac } from "../utils/platform";

export interface EditorFindBarController {
	caseSensitive: boolean;
	close: () => void;
	handleFindChange: (event: ChangeEvent<HTMLInputElement>) => void;
	handleFindKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	hasMatches: boolean;
	moveNext: () => void;
	movePrevious: () => void;
	query: string;
	regex: boolean;
	replaceAll: () => void;
	replaceCurrent: () => void;
	replacement: string;
	setReplacement: (value: string) => void;
	status: string;
	toggleCaseSensitive: () => void;
	toggleRegex: () => void;
}

type FindBarViewProps = {
	controller: EditorFindBarController;
	id: string;
	inputRef: RefObject<HTMLInputElement | null>;
	locale: AppLocale;
	onReplaceOpenChange: (open: boolean) => void;
	replaceOpen: boolean;
};

function isMacosFindNextShortcut(event: globalThis.KeyboardEvent): boolean {
	return (
		isMac() &&
		hasCommandModifier(event) &&
		!event.altKey &&
		event.key.toLowerCase() === "g"
	);
}

/** ⌘G and ⇧⌘G on macOS, from the find bar or the note. */
function useFindNextShortcuts({
	hasMatches,
	moveNext,
	movePrevious,
}: EditorFindBarController) {
	useEffect(() => {
		const onKeyDown = (event: globalThis.KeyboardEvent) => {
			if (!isMacosFindNextShortcut(event)) return;
			event.preventDefault();
			if (!hasMatches) return;
			if (event.shiftKey) movePrevious();
			else moveNext();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [hasMatches, moveNext, movePrevious]);
}

export function EditorFindBarView(props: FindBarViewProps) {
	const { controller, id, locale, replaceOpen } = props;
	useFindNextShortcuts(controller);
	return (
		<>
			<FindToolbar {...props} />
			{replaceOpen && (
				<ReplaceFields controller={controller} id={id} locale={locale} />
			)}
		</>
	);
}

function FindToolbar({
	controller,
	id,
	inputRef,
	locale,
	onReplaceOpenChange,
	replaceOpen,
}: FindBarViewProps) {
	return (
		<div className="flex min-w-0 items-center gap-1.5">
			<ReplaceToggle
				locale={locale}
				open={replaceOpen}
				onChange={onReplaceOpenChange}
			/>
			<FindInput
				controller={controller}
				id={id}
				inputRef={inputRef}
				locale={locale}
			/>
			<MatchCount id={id} status={controller.status} />
			<MatchNavigation controller={controller} locale={locale} />
			<FindOptions controller={controller} locale={locale} />
		</div>
	);
}

function ReplaceToggle({
	locale,
	open,
	onChange,
}: {
	locale: AppLocale;
	open: boolean;
	onChange: (open: boolean) => void;
}) {
	const label = translate(
		locale,
		open ? "editor.find.hideReplace" : "editor.find.showReplace",
	);
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-xs"
			aria-label={label}
			title={label}
			onClick={() => onChange(!open)}
		>
			<CaretRight
				className={`transition-transform ${open ? "rotate-90" : ""}`}
			/>
		</Button>
	);
}

function FindInput({
	controller,
	id,
	inputRef,
	locale,
}: {
	controller: EditorFindBarController;
	id: string;
	inputRef: RefObject<HTMLInputElement | null>;
	locale: AppLocale;
}) {
	return (
		<Input
			ref={inputRef}
			type="search"
			aria-label={translate(locale, "editor.find.findLabel")}
			placeholder={translate(locale, "editor.find.findPlaceholder")}
			value={controller.query}
			onChange={controller.handleFindChange}
			onKeyDown={controller.handleFindKeyDown}
			className="h-7 min-w-[12rem] flex-1 rounded px-2 text-xs"
			data-testid={`${id}-find-input`}
		/>
	);
}

function MatchCount({ id, status }: { id: string; status: string }) {
	return (
		<span
			className="min-w-[4.75rem] text-right text-xs text-muted-foreground"
			aria-live="polite"
			data-testid={`${id}-find-count`}
		>
			{status}
		</span>
	);
}

function MatchNavigation({
	controller,
	locale,
}: {
	controller: EditorFindBarController;
	locale: AppLocale;
}) {
	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				aria-label={translate(locale, "editor.find.previousMatch")}
				title={translate(locale, "editor.find.previousMatch")}
				disabled={!controller.hasMatches}
				onClick={controller.movePrevious}
			>
				<CaretUp />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				aria-label={translate(locale, "editor.find.nextMatch")}
				title={translate(locale, "editor.find.nextMatch")}
				disabled={!controller.hasMatches}
				onClick={controller.moveNext}
			>
				<CaretDown />
			</Button>
		</>
	);
}

function FindOptions({
	controller,
	locale,
}: {
	controller: EditorFindBarController;
	locale: AppLocale;
}) {
	return (
		<>
			<Button
				type="button"
				variant={controller.regex ? "secondary" : "ghost"}
				size="xs"
				aria-label={translate(locale, "editor.find.regex")}
				title={translate(locale, "editor.find.regex")}
				aria-pressed={controller.regex}
				onClick={controller.toggleRegex}
			>
				.*
			</Button>
			<Button
				type="button"
				variant={controller.caseSensitive ? "secondary" : "ghost"}
				size="xs"
				aria-label={translate(locale, "editor.find.matchCase")}
				title={translate(locale, "editor.find.matchCase")}
				aria-pressed={controller.caseSensitive}
				onClick={controller.toggleCaseSensitive}
			>
				Aa
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				aria-label={translate(locale, "editor.find.close")}
				title={translate(locale, "editor.find.close")}
				onClick={controller.close}
			>
				<X />
			</Button>
		</>
	);
}

function ReplaceFields({
	controller,
	id,
	locale,
}: {
	controller: EditorFindBarController;
	id: string;
	locale: AppLocale;
}) {
	return (
		<div className="ml-[1.875rem] flex min-w-0 items-center gap-1.5">
			<Input
				type="text"
				aria-label={translate(locale, "editor.find.replaceLabel")}
				placeholder={translate(locale, "editor.find.replacePlaceholder")}
				value={controller.replacement}
				onChange={(event) => controller.setReplacement(event.target.value)}
				className="h-7 min-w-[12rem] flex-1 rounded px-2 text-xs"
				data-testid={`${id}-replace-input`}
			/>
			<Button
				type="button"
				variant="outline"
				size="xs"
				disabled={!controller.hasMatches}
				onClick={controller.replaceCurrent}
			>
				{translate(locale, "editor.find.replace")}
			</Button>
			<Button
				type="button"
				variant="outline"
				size="xs"
				disabled={!controller.hasMatches}
				onClick={controller.replaceAll}
			>
				{translate(locale, "editor.find.replaceAll")}
			</Button>
		</div>
	);
}

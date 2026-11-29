export interface EditorFindRequest {
	id: number;
	path: string;
	replace: boolean;
}

import { type AppLocale, translate } from "../lib/i18n";

export function editorFindStatusText(
	locale: AppLocale,
	error: string | null,
	activeIndex: number,
	matchCount: number,
): string {
	if (error === "Invalid regex")
		return translate(locale, "editor.find.invalidRegex");
	if (error) return translate(locale, "editor.find.regexMustMatchText");
	if (matchCount === 0) return translate(locale, "editor.find.noMatches");
	return translate(locale, "editor.find.matchCount", {
		current: activeIndex + 1,
		total: matchCount,
	});
}

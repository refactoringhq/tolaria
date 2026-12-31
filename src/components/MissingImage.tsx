import { ImageSquare } from "@phosphor-icons/react";
import { translate } from "../lib/i18n";
import { useDocumentLocale } from "./markdownHighlightControlState";

/** What stands in a note for a picture that can't be shown (TOL-659), in the color of a code block. */
export function MissingImage({ description }: { description: string }) {
	const locale = useDocumentLocale();
	return (
		<div
			className="flex max-w-full items-center gap-3 rounded-lg bg-[var(--editor-code-block-background)] px-4 py-3 text-sm leading-5 text-muted-foreground"
			data-testid="missing-image"
		>
			<ImageSquare aria-hidden="true" className="shrink-0" size={20} />
			<div className="min-w-0 break-words">
				{description ? (
					<span className="block text-foreground">{description}</span>
				) : null}
				<span className="block">
					{translate(locale, "editor.image.unavailable")}
				</span>
			</div>
		</div>
	);
}

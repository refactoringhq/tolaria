import { Eye } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { type AppLocale, translate } from "../../lib/i18n";
import { type PlacedPill, pillPlacement } from "./pillPlacement";

/** Says that the vault can only be read. Why is in the notice below, so there is nothing to click. */
export function ReadOnlyPill({
	locale,
	inBar = false,
	testId = "read-only-pill",
}: PlacedPill & { locale: AppLocale }) {
	return (
		<Button
			asChild
			variant="ghost"
			size="sm"
			className={pillPlacement(inBar).className}
		>
			<span data-testid={testId}>
				<Eye size={16} />
				<span className="truncate text-xs font-medium">
					{translate(locale, "subscription.readOnly")}
				</span>
			</span>
		</Button>
	);
}

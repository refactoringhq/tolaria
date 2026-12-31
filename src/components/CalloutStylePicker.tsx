import { createElement } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type AppLocale, type TranslationKey, translate } from "../lib/i18n";
import {
	OBSIDIAN_CALLOUT_DEFINITIONS,
	type ObsidianCalloutType,
	resolveCalloutDefinition,
} from "../utils/calloutCatalog";
import { calloutIconForType } from "./calloutIcons";

function calloutStyleLabelKey(type: ObsidianCalloutType) {
	return `editor.slash.callout.${type}` satisfies TranslationKey;
}

interface CalloutStylePickerProps {
	calloutType: string;
	locale: AppLocale;
	onSelect: (type: ObsidianCalloutType) => void;
}

function calloutStyleIcon(type: string) {
	return createElement(calloutIconForType(type), {
		"aria-hidden": true,
		weight: "fill",
	});
}

export function CalloutStylePicker({
	calloutType,
	locale,
	onSelect,
}: CalloutStylePickerProps) {
	const current = resolveCalloutDefinition({ type: calloutType }).type;
	const label = translate(locale, "editor.callout.changeStyle");

	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				aria-label={label}
				className="tolaria-callout__style-trigger"
				title={label}
			>
				{calloutStyleIcon(calloutType)}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
				<DropdownMenuRadioGroup
					value={current}
					onValueChange={(value) => onSelect(value as ObsidianCalloutType)}
				>
					{OBSIDIAN_CALLOUT_DEFINITIONS.map(({ type }) => (
						<DropdownMenuRadioItem
							key={type}
							className={`tolaria-callout-style-option tolaria-callout--${resolveCalloutDefinition({ type }).family}`}
							value={type}
						>
							{calloutStyleIcon(type)}
							{translate(locale, calloutStyleLabelKey(type))}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

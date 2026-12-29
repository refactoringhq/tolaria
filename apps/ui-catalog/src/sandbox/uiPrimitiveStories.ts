import { createElement } from "react";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import {
	BadgeStory,
	BooleanControlStory,
	ButtonStory,
	CalendarStory,
	CardStory,
	ColorTokensStory,
	DialogStory,
	DropdownMenuStory,
	InputStory,
	PopoverStory,
	ScrollAreaStory,
	SelectStory,
	SliderStory,
	TabsStory,
	TextareaStory,
	TooltipStory,
	TypographyStory,
} from "./uiPrimitiveHarnesses.tsx";

export const UI_PRIMITIVE_STORIES: Readonly<Record<string, SandboxStorySpec>> =
	{
		"tokens.colors": {
			id: "tokens.colors",
			controls: [],
			render: () => createElement(ColorTokensStory),
		},
		"tokens.typography": {
			id: "tokens.typography",
			controls: [],
			render: () => createElement(TypographyStory),
		},
		"ui.button": {
			id: "ui.button",
			controls: [
				{
					id: "label",
					label: "Label",
					type: "text",
					defaultValue: "Create note",
				},
				{
					id: "size",
					label: "Size",
					type: "select",
					defaultValue: "default",
					options: [
						{ value: "xs", label: "XS" },
						{ value: "sm", label: "SM" },
						{ value: "default", label: "Default" },
						{ value: "lg", label: "LG" },
					],
				},
				{
					id: "disabled",
					label: "Disabled",
					type: "boolean",
					defaultValue: false,
				},
			],
			render: (controls) => createElement(ButtonStory, { controls }),
		},
		"ui.badge": {
			id: "ui.badge",
			controls: [
				{ id: "label", label: "Text", type: "text", defaultValue: "Can edit" },
			],
			render: (controls) => createElement(BadgeStory, { controls }),
		},
		"ui.input": {
			id: "ui.input",
			controls: [
				{
					id: "placeholder",
					label: "Placeholder",
					type: "text",
					defaultValue: "Email or @github username…",
				},
				{
					id: "disabled",
					label: "Disabled",
					type: "boolean",
					defaultValue: false,
				},
			],
			render: (controls) => createElement(InputStory, { controls }),
		},
		"ui.textarea": {
			id: "ui.textarea",
			controls: [
				{
					id: "disabled",
					label: "Disabled",
					type: "boolean",
					defaultValue: false,
				},
			],
			render: (controls) => createElement(TextareaStory, { controls }),
		},
		"ui.checkbox": {
			id: "ui.checkbox",
			controls: [
				{
					id: "disabled",
					label: "Disabled",
					type: "boolean",
					defaultValue: false,
				},
			],
			render: (controls) =>
				createElement(BooleanControlStory, {
					kind: "checkbox",
					label: "Keep notes available offline on this device",
					disabled: controls.disabled === true,
				}),
		},
		"ui.switch": {
			id: "ui.switch",
			controls: [
				{
					id: "disabled",
					label: "Disabled",
					type: "boolean",
					defaultValue: false,
				},
			],
			render: (controls) =>
				createElement(BooleanControlStory, {
					kind: "switch",
					label: "Anyone with the link can view this note",
					disabled: controls.disabled === true,
				}),
		},
		"ui.slider": {
			id: "ui.slider",
			controls: [],
			render: () => createElement(SliderStory),
		},
		"ui.select": {
			id: "ui.select",
			controls: [],
			render: () => createElement(SelectStory),
		},
		"ui.tabs": {
			id: "ui.tabs",
			controls: [],
			render: () => createElement(TabsStory),
		},
		"ui.dialog": {
			id: "ui.dialog",
			controls: [],
			render: () => createElement(DialogStory),
		},
		"ui.dropdown-menu": {
			id: "ui.dropdown-menu",
			controls: [],
			render: () => createElement(DropdownMenuStory),
		},
		"ui.popover": {
			id: "ui.popover",
			controls: [],
			render: () => createElement(PopoverStory),
		},
		"ui.tooltip": {
			id: "ui.tooltip",
			controls: [],
			render: () => createElement(TooltipStory),
		},
		"ui.calendar": {
			id: "ui.calendar",
			controls: [],
			render: () => createElement(CalendarStory),
		},
		"ui.card": {
			id: "ui.card",
			controls: [],
			render: () => createElement(CardStory),
		},
		"ui.scroll-area": {
			id: "ui.scroll-area",
			controls: [],
			render: () => createElement(ScrollAreaStory),
		},
	};

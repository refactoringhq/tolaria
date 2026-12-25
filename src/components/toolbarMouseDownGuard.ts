const TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR = [
	'[role="menu"]',
	'[role="dialog"]',
	"button",
	'[role="button"]',
	"input",
	"textarea",
	'[contenteditable="true"]',
].join(", ");

const LINK_TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR = [
	'[role="menu"]',
	'[role="dialog"]',
	"button[aria-haspopup]",
	"input",
	"textarea",
	'[contenteditable="true"]',
].join(", ");

type ToolbarMouseDownEvent = {
	target: EventTarget | null;
	preventDefault: () => void;
};

export function handleToolbarMouseDownCapture(event: ToolbarMouseDownEvent) {
	const target = event.target;
	const toolbar =
		target instanceof HTMLElement ? target.closest(".bn-toolbar") : null;
	const isFormattingToolbar =
		toolbar && !toolbar.classList.contains("bn-link-toolbar");
	preventDefaultOutsideInteractiveToolbarTargets(
		event,
		isFormattingToolbar
			? TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR
			: LINK_TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR,
	);
}

function preventDefaultOutsideInteractiveToolbarTargets(
	event: ToolbarMouseDownEvent,
	allowSelector: string,
) {
	const target = event.target;
	if (!(target instanceof HTMLElement) || target.closest(allowSelector)) return;
	event.preventDefault();
}

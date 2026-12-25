const TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR = [
	'[role="menu"]',
	'[role="dialog"]',
	"button",
	'[role="button"]',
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
	if (
		!(target instanceof HTMLElement) ||
		target.closest(TOOLBAR_MOUSE_DOWN_ALLOW_SELECTOR)
	)
		return;
	event.preventDefault();
}

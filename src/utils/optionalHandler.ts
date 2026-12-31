/**
 * `handler`, or nothing when the page doesn't have what it leads to (no callback, or no right to
 * change the vault): menus and buttons then leave the action out.
 */
export function optionalHandler<Handler>(
	available: unknown,
	handler: Handler,
): Handler | undefined {
	return available ? handler : undefined;
}

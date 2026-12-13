/** Tauri IPC header values must be ASCII; base64 keeps non-Latin paths and filenames intact. */
export function encodeIpcHeaders(
	values: Record<string, string>,
): Record<string, string> {
	const encoder = new TextEncoder();
	return Object.fromEntries(
		Object.entries(values).map(([name, value]) => [
			name,
			btoa(
				Array.from(encoder.encode(value), (byte) =>
					String.fromCharCode(byte),
				).join(""),
			),
		]),
	);
}

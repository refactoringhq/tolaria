export function installFixtureVaultDesktopBridgeInBrowser(): void {
	const dispatchBrowserMenuCommand =
		window.__laputaTest?.dispatchBrowserMenuCommand ??
		(() => {
			throw new Error(
				"Tolaria test bridge is missing dispatchBrowserMenuCommand",
			);
		});

	const specialHandlers: Record<
		string,
		(args?: Record<string, unknown>) => unknown
	> = {
		trigger_menu_command: (args) => {
			dispatchBrowserMenuCommand(String(args?.id ?? ""));
			return null;
		},
	};

	type ByteInvokeOptions = { headers?: Record<string, string> };
	const decoder = new TextDecoder("utf-8", { fatal: true });
	const decodeHeader = (options: ByteInvokeOptions | undefined, name: string) =>
		decoder.decode(
			Uint8Array.from(atob(options?.headers?.[name] ?? ""), (character) =>
				character.charCodeAt(0),
			),
		);

	const decodeByteSave = (
		args: Uint8Array,
		options?: ByteInvokeOptions,
	): Record<string, unknown> => ({
		path: decodeHeader(options, "x-tolaria-note-path"),
		content: decoder.decode(args),
	});

	const decodeImageByteSave = (
		args: Uint8Array,
		options?: ByteInvokeOptions,
	): Record<string, unknown> => ({
		vaultPath: decodeHeader(options, "x-tolaria-vault-path"),
		filename: decodeHeader(options, "x-tolaria-image-filename"),
		data: btoa(Array.from(args, (byte) => String.fromCharCode(byte)).join("")),
	});

	const byteCommands: Record<
		string,
		{
			command: string;
			decode: (
				args: Uint8Array,
				options?: ByteInvokeOptions,
			) => Record<string, unknown>;
		}
	> = {
		save_note_content_bytes: {
			command: "save_note_content",
			decode: decodeByteSave,
		},
		save_image_bytes: { command: "save_image", decode: decodeImageByteSave },
	};

	const invoke = (
		command: string,
		args?: Record<string, unknown> | Uint8Array,
		options?: { headers?: Record<string, string> },
	): unknown => {
		if (args instanceof Uint8Array) {
			const byteCommand = byteCommands[command];
			if (!byteCommand) throw new Error(`Unexpected byte body: ${command}`);
			return invoke(byteCommand.command, byteCommand.decode(args, options));
		}
		const handler =
			specialHandlers[command] ?? window.__mockHandlers?.[command];
		if (!handler) throw new Error(`Unhandled invoke: ${command}`);
		return handler(args);
	};

	Object.defineProperty(window, "__TAURI__", {
		configurable: true,
		value: {},
	});
	Object.defineProperty(window, "__TAURI_INTERNALS__", {
		configurable: true,
		value: { invoke },
	});
}

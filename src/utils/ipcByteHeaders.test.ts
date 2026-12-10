import { describe, expect, it } from "vitest";
import { encodeIpcHeaders } from "./ipcByteHeaders";

function decodeHeader(value: string): string {
	return new TextDecoder().decode(
		Uint8Array.from(atob(value), (character) => character.charCodeAt(0)),
	);
}

describe("encodeIpcHeaders", () => {
	it("encodes every header value as ASCII-safe base64 UTF-8", () => {
		const headers = encodeIpcHeaders({
			"x-tolaria-vault-path": "/Users/me/日本 vault",
			"x-tolaria-image-filename": "photo 🖼.png",
		});

		expect(Object.keys(headers)).toEqual([
			"x-tolaria-vault-path",
			"x-tolaria-image-filename",
		]);
		expect(
			Object.values(headers).every((value) => /^[A-Za-z0-9+/=]*$/u.test(value)),
		).toBe(true);
		expect(decodeHeader(headers["x-tolaria-vault-path"])).toBe(
			"/Users/me/日本 vault",
		);
		expect(decodeHeader(headers["x-tolaria-image-filename"])).toBe(
			"photo 🖼.png",
		);
	});
});

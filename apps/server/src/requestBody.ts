import { VaultError } from "./errors.ts";

/** Reading a request's JSON body: a field of the wrong type is a `400`, never a guess. */

export function invalidRequest(message: string): VaultError {
	return new VaultError(400, "invalid_request", message);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return value instanceof Object && !Array.isArray(value);
}

export function jsonObject(bytes: Buffer): Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(bytes.toString("utf8"));
	} catch {
		throw invalidRequest("the body is not valid JSON");
	}
	if (isRecord(parsed)) return parsed;
	throw invalidRequest("the body must be a JSON object");
}

export function optionalString(
	value: unknown,
	name: string,
): string | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== "string")
		throw invalidRequest(`${name} must be a string`);
	return value;
}

export function optionalFlag(
	value: unknown,
	name: string,
): boolean | undefined {
	if (value === undefined || value === null) return undefined;
	if (typeof value !== "boolean")
		throw invalidRequest(`${name} must be a boolean`);
	return value;
}

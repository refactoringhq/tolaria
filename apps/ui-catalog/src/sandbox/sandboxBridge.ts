import type { CatalogTheme } from "../../scenarios/schema.ts";

export type ControlValue = boolean | string | number;

export type ControlMap = Record<string, ControlValue>;

export interface ControlDefinition {
	readonly id: string;
	readonly label: string;
	readonly type: "boolean" | "select" | "text" | "number";
	readonly defaultValue: ControlValue;
	readonly options?: readonly { readonly value: string; readonly label: string }[];
	readonly min?: number;
	readonly max?: number;
	readonly step?: number;
}

export interface SandboxEvent {
	id: string;
	time: string;
	name: string;
	detail: string;
}

export type ParentToSandboxMessage =
	| { type: "catalog:set-theme"; theme: CatalogTheme }
	| { type: "catalog:set-controls"; controls: ControlMap }
	| { type: "catalog:reset" };

export type SandboxToParentMessage =
	| {
			type: "sandbox:ready";
			targetId: string;
			controls: readonly ControlDefinition[];
			values: ControlMap;
	  }
	| { type: "sandbox:event"; event: SandboxEvent }
	| { type: "sandbox:error"; message: string };

let eventCounter = 0;

export function validOwnOrigin(): string | null {
	const { origin } = window.location;
	return origin && origin !== "null" ? origin : null;
}

export function applySandboxTheme(theme: CatalogTheme): void {
	document.documentElement.dataset.theme = theme;
	document.documentElement.classList.toggle("dark", theme === "dark");
	document.documentElement.style.colorScheme = theme;
}

export function postToParent(message: SandboxToParentMessage): void {
	const origin = validOwnOrigin();
	if (!origin) return;
	if (!window.parent || window.parent === window) return;
	window.parent.postMessage(message, origin);
}

export function createSandboxEvent(name: string, detail: string): SandboxEvent {
	eventCounter += 1;
	const time = new Date().toTimeString().slice(0, 8);
	return { id: `evt-${eventCounter}`, time, name, detail };
}

export function emitSandboxEvent(name: string, detail: string): void {
	postToParent({
		type: "sandbox:event",
		event: createSandboxEvent(name, detail),
	});
}

export function defaultControlsOf(
	definitions: readonly ControlDefinition[],
): ControlMap {
	const values: ControlMap = {};
	for (const def of definitions) {
		values[def.id] = def.defaultValue;
	}
	return values;
}

export function isSameOriginMessage(event: MessageEvent): boolean {
	const origin = validOwnOrigin();
	return origin !== null && event.origin === origin;
}

export function isPlainObject(
	value: unknown,
): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isParentCommand(data: unknown): data is ParentToSandboxMessage {
	if (!isPlainObject(data)) return false;
	if (data.type === "catalog:reset") return true;
	if (data.type === "catalog:set-theme") {
		return data.theme === "light" || data.theme === "dark";
	}
	if (data.type === "catalog:set-controls") {
		return isPlainObject(data.controls);
	}
	return false;
}

export function subscribeParentMessages(
	handler: (message: ParentToSandboxMessage) => void,
): () => void {
	const listener = (event: MessageEvent) => {
		if (window.parent === window || event.source !== window.parent) return;
		if (!isSameOriginMessage(event) || !isParentCommand(event.data)) return;
		handler(event.data);
	};
	window.addEventListener("message", listener);
	return () => window.removeEventListener("message", listener);
}

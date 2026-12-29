declare module "jsdom" {
	export interface JsdomAttr {
		readonly name: string;
		readonly value: string;
	}

	export interface JsdomElement {
		readonly tagName: string;
		readonly attributes: Iterable<JsdomAttr>;
		readonly classList: { toggle(token: string, force?: boolean): boolean };
		readonly style: { colorScheme: string };
		getAttribute(name: string): string | null;
		setAttribute(name: string, value: string): void;
		removeAttribute(name: string): void;
		remove(): void;
	}

	export interface JsdomDocument {
		readonly documentElement: JsdomElement;
		querySelectorAll(selector: string): Iterable<JsdomElement>;
	}

	export class JSDOM {
		constructor(html?: string);
		readonly window: { readonly document: JsdomDocument };
		serialize(): string;
	}
}

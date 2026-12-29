import {
	type Dispatch,
	type RefObject,
	type SetStateAction,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { CatalogTheme } from "../../scenarios/schema.ts";
import {
	type ControlDefinition,
	type ControlMap,
	type ControlValue,
	isPlainObject,
	isSameOriginMessage,
	type ParentToSandboxMessage,
	type SandboxEvent,
	type SandboxToParentMessage,
	validOwnOrigin,
} from "../sandbox/sandboxBridge.ts";

export interface SandboxConnection {
	iframeRef: RefObject<HTMLIFrameElement | null>;
	controls: readonly ControlDefinition[];
	values: ControlMap;
	events: readonly SandboxEvent[];
	sandboxError: string | null;
	resetKey: number;
	setControlValue: (id: string, value: ControlValue) => void;
	resetSandbox: () => void;
	clearEvents: () => void;
}

interface ScopedSandboxState {
	targetId: string;
	controls: readonly ControlDefinition[];
	values: ControlMap;
	events: SandboxEvent[];
	sandboxError: string | null;
}

function emptyScopedState(targetId: string): ScopedSandboxState {
	return {
		targetId,
		controls: [],
		values: {},
		events: [],
		sandboxError: null,
	};
}

function sendMessage(
	iframe: HTMLIFrameElement | null,
	message: ParentToSandboxMessage,
): void {
	const target = iframe?.contentWindow;
	if (!target) return;
	const origin = validOwnOrigin();
	if (!origin) return;
	target.postMessage(message, origin);
}

function applyReadyPayload(
	base: ScopedSandboxState,
	targetId: string,
	msg: Partial<SandboxToParentMessage>,
): ScopedSandboxState {
	if (msg.type !== "sandbox:ready" || msg.targetId !== targetId) return base;
	if (!Array.isArray(msg.controls) || !isPlainObject(msg.values)) return base;
	return {
		...base,
		controls: msg.controls,
		values: msg.values as ControlMap,
		sandboxError: null,
	};
}

function reduceSandboxMessage(
	prev: ScopedSandboxState,
	targetId: string,
	msg: Partial<SandboxToParentMessage>,
): ScopedSandboxState {
	const base = prev.targetId === targetId ? prev : emptyScopedState(targetId);
	if (msg.type === "sandbox:ready") {
		return applyReadyPayload(base, targetId, msg);
	}
	if (msg.type === "sandbox:event" && isPlainObject(msg.event)) {
		return {
			...base,
			events: [msg.event as SandboxEvent, ...base.events].slice(0, 40),
		};
	}
	if (msg.type === "sandbox:error" && typeof msg.message === "string") {
		return { ...base, sandboxError: msg.message };
	}
	return base;
}

function useSandboxMessageListener(
	iframeRef: RefObject<HTMLIFrameElement | null>,
	targetId: string,
	setScoped: Dispatch<SetStateAction<ScopedSandboxState>>,
): void {
	useEffect(() => {
		const listener = (event: MessageEvent) => {
			if (!isSameOriginMessage(event)) return;
			const iframeWin = iframeRef.current?.contentWindow;
			if (!iframeWin || event.source !== iframeWin) return;
			const msg = event.data as Partial<SandboxToParentMessage> | null;
			if (!msg || typeof msg.type !== "string") return;
			setScoped((prev) => reduceSandboxMessage(prev, targetId, msg));
		};
		window.addEventListener("message", listener);
		return () => window.removeEventListener("message", listener);
	}, [iframeRef, targetId, setScoped]);
}

export function useSandboxConnection(
	targetId: string,
	theme: CatalogTheme,
	isSandboxApp: boolean,
): SandboxConnection {
	const iframeRef = useRef<HTMLIFrameElement | null>(null);
	const [scoped, setScoped] = useState<ScopedSandboxState>(() =>
		emptyScopedState(targetId),
	);
	const [resetKey, setResetKey] = useState(0);

	const active =
		scoped.targetId === targetId ? scoped : emptyScopedState(targetId);

	useEffect(() => {
		if (!isSandboxApp) return;
		sendMessage(iframeRef.current, { type: "catalog:set-theme", theme });
	}, [theme, isSandboxApp]);

	useSandboxMessageListener(iframeRef, targetId, setScoped);

	const setControlValue = useCallback(
		(id: string, value: ControlValue) => {
			setScoped((prev) => {
				const base =
					prev.targetId === targetId ? prev : emptyScopedState(targetId);
				const nextValues = { ...base.values, [id]: value };
				sendMessage(iframeRef.current, {
					type: "catalog:set-controls",
					controls: nextValues,
				});
				return { ...base, values: nextValues };
			});
		},
		[targetId],
	);

	const resetSandbox = useCallback(() => {
		setScoped((prev) => ({
			...(prev.targetId === targetId ? prev : emptyScopedState(targetId)),
			events: [],
			sandboxError: null,
		}));
		if (isSandboxApp) sendMessage(iframeRef.current, { type: "catalog:reset" });
		setResetKey((n) => n + 1);
	}, [isSandboxApp, targetId]);

	const clearEvents = useCallback(
		() =>
			setScoped((prev) => ({
				...(prev.targetId === targetId ? prev : emptyScopedState(targetId)),
				events: [],
			})),
		[targetId],
	);

	return {
		iframeRef,
		controls: active.controls,
		values: active.values,
		events: active.events,
		sandboxError: active.sandboxError,
		resetKey,
		setControlValue,
		resetSandbox,
		clearEvents,
	};
}

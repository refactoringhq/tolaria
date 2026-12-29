import { useEffect, useMemo, useState } from "react";
import type { CatalogTheme } from "../../scenarios/schema.ts";
import { getComponentStory } from "./componentStoryRegistry.ts";
import {
	applySandboxTheme,
	type ControlMap,
	defaultControlsOf,
	postToParent,
	subscribeParentMessages,
} from "./sandboxBridge.ts";
import { SandboxErrorBoundary } from "./SandboxFrameShell.tsx";
import { getSandboxScenario } from "./scenarioRegistry.ts";
import type { SandboxStorySpec } from "./scenarioTypes.ts";

interface SandboxTarget {
	kind: "scenario" | "component";
	id: string;
	theme: CatalogTheme;
}

function parseSandboxTarget(): SandboxTarget {
	const params = new URLSearchParams(window.location.search);
	const component = params.get("component");
	const scenario = params.get("scenario");
	const theme: CatalogTheme =
		params.get("theme") === "dark" ? "dark" : "light";
	if (component) return { kind: "component", id: component, theme };
	return {
		kind: "scenario",
		id: scenario ?? "desktop.commands.create-note",
		theme,
	};
}

function resolveStory(target: SandboxTarget): SandboxStorySpec | undefined {
	return target.kind === "component"
		? getComponentStory(target.id)
		: getSandboxScenario(target.id);
}

export function SandboxApp() {
	const target = useMemo(() => parseSandboxTarget(), []);
	const story = useMemo(() => resolveStory(target), [target]);
	const [controls, setControls] = useState<ControlMap>(() =>
		story ? defaultControlsOf(story.controls) : {},
	);
	const [resetEpoch, setResetEpoch] = useState(0);

	useEffect(() => {
		applySandboxTheme(target.theme);
	}, [target.theme]);

	useEffect(() => {
		if (!story) return;
		postToParent({
			type: "sandbox:ready",
			targetId: target.id,
			controls: story.controls,
			values: defaultControlsOf(story.controls),
		});
	}, [story, target.id]);

	useEffect(() => {
		return subscribeParentMessages((message) => {
			if (message.type === "catalog:set-theme") {
				applySandboxTheme(message.theme);
			} else if (message.type === "catalog:set-controls") {
				setControls(message.controls);
			} else if (message.type === "catalog:reset") {
				if (story) setControls(defaultControlsOf(story.controls));
				setResetEpoch((n) => n + 1);
			}
		});
	}, [story]);

	if (!story) {
		return (
			<div
				data-testid="sandbox-missing"
				className="flex h-dvh items-center justify-center p-6 text-xs text-[var(--text-secondary)]"
			>
				No live mount registered for <code className="ml-1">{target.id}</code>.
			</div>
		);
	}

	return (
		<SandboxErrorBoundary key={`${target.id}-${resetEpoch}`}>
			{story.render(controls)}
		</SandboxErrorBoundary>
	);
}

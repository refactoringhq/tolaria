import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { emitSandboxEvent } from "./sandboxBridge.ts";
import { installSandboxNetworkGuard } from "./sandboxNetworkGuard.ts";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import {
	installVirtualHostedBackend,
	type VirtualBackendOptions,
} from "./virtualBackend.ts";

const RealTolariaApp = lazy(() => import("@/App"));

type PostBootAction =
	| "vault-switcher"
	| "folders"
	| "inbox"
	| "layout-kanban"
	| "layout-calendar"
	| "layout-graph"
	| "editor-raw"
	| "editor-find"
	| "editor-inspector"
	| "editor-slash"
	| "editor-callout-style"
	| "git-sync-menu"
	| "ai-panel";

interface AppScenarioConfig {
	readonly platform: "desktop" | "web";
	readonly backend?: VirtualBackendOptions;
	readonly initialPath?: string;
	readonly postBoot?: PostBootAction;
}

function clickMatching(selector: string): boolean {
	const el = document.querySelector<HTMLElement>(selector);
	if (!el) return false;
	el.click();
	return true;
}

function clickByAriaOrText(pattern: RegExp): boolean {
	const buttons = document.querySelectorAll<HTMLElement>(
		'button, [role="button"], [role="option"], [role="tab"]',
	);
	for (const el of buttons) {
		const label = `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`;
		if (pattern.test(label)) {
			el.click();
			return true;
		}
	}
	return false;
}

const POST_BOOT_RUNNERS: Readonly<Record<PostBootAction, () => boolean>> = {
	"vault-switcher": () => {
		if (window.__mockHandlers)
			window.__mockHandlers.vault_git_host = () => "github.com";
		return clickMatching('[data-testid="status-vault-trigger"]');
	},
	folders: () => clickByAriaOrText(/Folders/i),
	inbox: () => clickByAriaOrText(/^Inbox\b/i),
	"layout-kanban": () => clickByAriaOrText(/Kanban/i),
	"layout-calendar": () => clickByAriaOrText(/Calendar/i),
	"layout-graph": () => clickByAriaOrText(/Graph/i),
	"editor-raw": () => clickByAriaOrText(/Raw Markdown|Source mode/i),
	"editor-find": () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", { key: "f", metaKey: true, bubbles: true }),
		);
		return true;
	},
	"editor-inspector": () => clickByAriaOrText(/Inspector|Properties/i),
	"editor-slash": () => Boolean(document.querySelector(".bn-editor")),
	"editor-callout-style": () => {
		const trigger = document.querySelector<HTMLElement>(
			".tolaria-callout__style-trigger",
		);
		trigger?.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
		);
		return Boolean(trigger);
	},
	"git-sync-menu": () => clickByAriaOrText(/Sync|Git/i),
	"ai-panel": () => clickByAriaOrText(/AI Workspace|Ask AI|AI Panel/i),
};

function seedSandboxLocalStorage(): void {
	window.localStorage.setItem("ff_graph_layout", "true");
	window.localStorage.setItem("tolaria:claude-code-onboarding-dismissed", "1");
	window.localStorage.setItem("tolaria_welcome_dismissed", "1");
}

function useAppBootstrap(
	scenarioId: string,
	config: AppScenarioConfig,
): boolean {
	const [readyId, setReadyId] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		seedSandboxLocalStorage();
		const prevUrl = `${window.location.pathname}${window.location.search}`;
		if (config.initialPath) {
			window.history.replaceState(null, "", config.initialPath);
		}
		const teardownGuard = installSandboxNetworkGuard();
		const teardownBackend =
			config.platform === "web"
				? installVirtualHostedBackend(config.backend ?? {})
				: undefined;

		void Promise.resolve().then(() => {
			if (cancelled) return;
			setReadyId(scenarioId);
			emitSandboxEvent("app-shell:boot", `${config.platform} · ${scenarioId}`);
		});

		return () => {
			cancelled = true;
			teardownBackend?.();
			teardownGuard();
			if (config.initialPath) {
				window.history.replaceState(null, "", prevUrl);
			}
		};
	}, [scenarioId, config]);

	return readyId === scenarioId;
}

function usePostBootTransition(
	ready: boolean,
	action: PostBootAction | undefined,
): void {
	useEffect(() => {
		if (!ready || !action) return;
		const run = POST_BOOT_RUNNERS[action];
		let attempts = 0;
		const timer = window.setInterval(() => {
			attempts += 1;
			if (run() || attempts >= 20) window.clearInterval(timer);
		}, 250);
		return () => window.clearInterval(timer);
	}, [ready, action]);
}

function RealAppStage({
	scenarioId,
	config,
}: {
	scenarioId: string;
	config: AppScenarioConfig;
}) {
	const ready = useAppBootstrap(scenarioId, config);
	usePostBootTransition(ready, config.postBoot);
	if (!ready) return null;

	return (
		<TooltipProvider>
			<div data-testid="sandbox-stage" className="h-dvh w-full overflow-hidden">
				<Suspense
					fallback={
						<div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
							Booting live Tolaria {config.platform} shell…
						</div>
					}
				>
					<RealTolariaApp />
				</Suspense>
			</div>
		</TooltipProvider>
	);
}

const APP_SHELL_CONFIGS: Readonly<Record<string, AppScenarioConfig>> = {
	"desktop.workspace.default": { platform: "desktop" },
	"desktop.workspace.vault-switcher": {
		platform: "desktop",
		postBoot: "vault-switcher",
	},
	"desktop.workspace.folders": { platform: "desktop", postBoot: "folders" },
	"desktop.workspace.inbox": { platform: "desktop", postBoot: "inbox" },
	"desktop.collections.list": { platform: "desktop" },
	"desktop.collections.kanban": {
		platform: "desktop",
		postBoot: "layout-kanban",
	},
	"desktop.collections.calendar": {
		platform: "desktop",
		postBoot: "layout-calendar",
	},
	"desktop.collections.graph": {
		platform: "desktop",
		postBoot: "layout-graph",
	},
	"desktop.editor.rich": { platform: "desktop" },
	"desktop.editor.slash-menu": {
		platform: "desktop",
		postBoot: "editor-slash",
	},
	"desktop.editor.raw": { platform: "desktop", postBoot: "editor-raw" },
	"desktop.editor.callout-style": {
		platform: "desktop",
		postBoot: "editor-callout-style",
	},
	"desktop.editor.find": { platform: "desktop", postBoot: "editor-find" },
	"desktop.editor.inspector": {
		platform: "desktop",
		postBoot: "editor-inspector",
	},
	"desktop.editor.backlink-preview": {
		platform: "desktop",
		postBoot: "editor-inspector",
	},
	"desktop.git.sync-menu": { platform: "desktop", postBoot: "git-sync-menu" },
	"desktop.ai.panel": { platform: "desktop", postBoot: "ai-panel" },

	"sharing.received": {
		platform: "web",
		initialPath: "/vaults/v_shared/?note=roadmap%2Fq1-architecture.md",
		backend: { accessMode: "shared-editor" },
	},
	"sharing.link-view": {
		platform: "web",
		initialPath: "/links/sample-view",
		backend: { accessMode: "link-view" },
	},
	"sharing.link-edit": {
		platform: "web",
		initialPath: "/links/sample-edit",
		backend: { accessMode: "link-edit" },
	},
	"login.return-to-note": {
		platform: "web",
		initialPath: "/?note=roadmap%2Fq1-architecture.md",
		backend: { accessMode: "owner" },
	},
	"onboarding.ready": {
		platform: "web",
		initialPath: "/?note=Welcome.md",
		backend: { accessMode: "owner", starterVault: true },
	},
	"web.workspace.frame": {
		platform: "web",
		initialPath: "/?note=roadmap%2Fq1-architecture.md",
		backend: { accessMode: "owner" },
	},
	"web.collections.list": {
		platform: "web",
		backend: { accessMode: "owner" },
	},
	"web.collections.kanban": {
		platform: "web",
		backend: { accessMode: "owner" },
		postBoot: "layout-kanban",
	},
	"web.collections.calendar": {
		platform: "web",
		backend: { accessMode: "owner" },
		postBoot: "layout-calendar",
	},
	"web.collections.graph": {
		platform: "web",
		backend: { accessMode: "owner" },
		postBoot: "layout-graph",
	},
};

export const APP_SHELL_SCENARIOS: Readonly<Record<string, SandboxStorySpec>> =
	Object.fromEntries(
		Object.entries(APP_SHELL_CONFIGS).map(([id, config]) => [
			id,
			{
				id,
				controls: [],
				render: () => <RealAppStage scenarioId={id} config={config} />,
			},
		]),
	);

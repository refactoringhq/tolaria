import { Component, type ErrorInfo, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { postToParent } from "./sandboxBridge.ts";

interface ErrorBoundaryState {
	error: string | null;
}

export class SandboxErrorBoundary extends Component<
	{ children: ReactNode },
	ErrorBoundaryState
> {
	override state: ErrorBoundaryState = { error: null };

	static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
		return {
			error: error instanceof Error ? error.message : String(error),
		};
	}

	override componentDidCatch(error: unknown, info: ErrorInfo): void {
		const msg = error instanceof Error ? error.message : String(error);
		postToParent({
			type: "sandbox:error",
			message: `${msg}${info.componentStack ? `\n${info.componentStack}` : ""}`,
		});
	}

	override render(): ReactNode {
		if (this.state.error) {
			return (
				<div
					role="alert"
					data-testid="sandbox-error"
					className="flex h-full items-center justify-center p-6"
				>
					<div className="max-w-lg rounded-xl border border-[var(--accent-red)] bg-[var(--surface-app)] p-5 text-xs text-[var(--accent-red-text)]">
						<p className="font-semibold">Live component failed to render</p>
						<pre className="mt-2 whitespace-pre-wrap font-mono text-[11px]">
							{this.state.error}
						</pre>
					</div>
				</div>
			);
		}
		return this.props.children;
	}
}

export type StageLayout =
	| "centered"
	| "full"
	| "popover"
	| "workspace-bar"
	| "dialog-backdrop";

export function SandboxStageFrame({
	layout = "centered",
	children,
}: {
	layout?: StageLayout;
	children: ReactNode;
}) {
	if (layout === "full") {
		return (
			<TooltipProvider>
				<div
					data-testid="sandbox-stage"
					className="h-dvh w-full overflow-auto bg-[var(--surface-app)] text-[var(--text-primary)]"
				>
					{children}
				</div>
			</TooltipProvider>
		);
	}
	if (layout === "workspace-bar") {
		return (
			<TooltipProvider>
				<div
					data-testid="sandbox-stage"
					className="flex h-dvh w-full flex-col bg-[var(--surface-sidebar)] text-[var(--text-primary)]"
				>
					<div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
						<p className="text-sm font-medium text-[var(--text-heading)]">
							Product Notes · Q1 Architecture Roadmap
						</p>
						<p className="max-w-md text-xs text-[var(--text-secondary)]">
							Live interactive workspace chrome — interact with controls,
							notices, pills, and menus below.
						</p>
					</div>
					{children}
				</div>
			</TooltipProvider>
		);
	}
	if (layout === "popover") {
		return (
			<TooltipProvider>
				<div
					data-testid="sandbox-stage"
					className="flex h-dvh w-full items-start justify-start bg-[var(--surface-sidebar)] p-8 text-[var(--text-primary)]"
				>
					{children}
				</div>
			</TooltipProvider>
		);
	}
	return (
		<TooltipProvider>
			<div
				data-testid="sandbox-stage"
				className="flex min-h-dvh w-full items-center justify-center bg-[var(--surface-sidebar)] p-6 text-[var(--text-primary)]"
			>
				{children}
			</div>
		</TooltipProvider>
	);
}

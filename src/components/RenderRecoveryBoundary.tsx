import { Component, Fragment, type ReactNode } from "react";
import { trackEvent } from "../lib/telemetry";

export const MAX_VIRTUAL_LIST_RECOVERIES = 3;
export const VIRTUAL_LIST_RECOVERY_RESET_MS = 2000;

type RecoverySurface = "editor" | "note_list";

interface RenderRecoveryBoundaryProps<Reason extends string> {
	children: (generation: number) => ReactNode;
	classifyError: (error: unknown) => Reason | null;
	maxRemounts: number;
	resetAfterMs?: number;
	surface: RecoverySurface;
	onFallback?: (reason: Reason) => void;
	onRecover?: (attempt: number, reason: Reason) => void;
}

interface RenderRecoveryBoundaryState {
	error: unknown;
	generation: number;
	remounts: number;
}

const RECOVERED_RENDER_ERROR_MARK = "__tolariaRecoveredRenderError";

export function markRecoveredRenderError(error: unknown): void {
	if (error instanceof Error)
		Reflect.set(error, RECOVERED_RENDER_ERROR_MARK, true);
}

export function hasRecoveredRenderErrorMark(error: unknown): boolean {
	return (
		error instanceof Error &&
		Reflect.get(error, RECOVERED_RENDER_ERROR_MARK) === true
	);
}

export class RenderRecoveryBoundary<Reason extends string> extends Component<
	RenderRecoveryBoundaryProps<Reason>,
	RenderRecoveryBoundaryState
> {
	private recoveryFrame: number | null = null;
	private resetTimer: number | null = null;
	private fallbackRequested = false;

	state: RenderRecoveryBoundaryState = {
		error: null,
		generation: 0,
		remounts: 0,
	};

	static getDerivedStateFromError(
		error: unknown,
	): Partial<RenderRecoveryBoundaryState> {
		markRecoveredRenderError(error);
		return { error };
	}

	componentDidCatch(error: unknown): void {
		const reason = this.props.classifyError(error);
		if (!reason) return;
		markRecoveredRenderError(error);
		this.cancelReset();
		if (this.state.remounts >= this.props.maxRemounts) {
			if (this.fallbackRequested) return;
			this.fallbackRequested = true;
			if (this.props.surface === "editor")
				trackEvent("editor_render_fallback", { reason });
			queueMicrotask(() => this.props.onFallback?.(reason));
			return;
		}

		const attempt = this.state.remounts + 1;
		trackEvent(
			this.props.surface === "editor"
				? "editor_render_recovered"
				: "note_list_render_recovered",
			{ reason, attempt },
		);
		this.props.onRecover?.(attempt, reason);
		this.scheduleRecovery();
	}

	componentDidUpdate(): void {
		this.scheduleRecovery();
		this.scheduleReset();
	}

	componentWillUnmount(): void {
		if (this.recoveryFrame !== null)
			window.cancelAnimationFrame(this.recoveryFrame);
		this.cancelReset();
	}

	private scheduleRecovery(): void {
		if (!this.state.error) return;
		if (!this.props.classifyError(this.state.error)) return;
		if (this.state.remounts >= this.props.maxRemounts) return;
		if (this.recoveryFrame !== null) return;
		this.recoveryFrame = window.requestAnimationFrame(() => {
			this.recoveryFrame = null;
			this.setState(({ generation, remounts }) => ({
				error: null,
				generation: generation + 1,
				remounts: remounts + 1,
			}));
		});
	}

	private scheduleReset(): void {
		const { resetAfterMs } = this.props;
		if (!resetAfterMs) return;
		if (this.state.error) return;
		if (this.state.remounts === 0) return;
		if (this.resetTimer !== null) return;
		this.resetTimer = window.setTimeout(() => {
			this.resetTimer = null;
			this.setState({ remounts: 0 });
		}, resetAfterMs);
	}

	private cancelReset(): void {
		if (this.resetTimer === null) return;
		window.clearTimeout(this.resetTimer);
		this.resetTimer = null;
	}

	render(): ReactNode {
		if (this.state.error) {
			if (!this.props.classifyError(this.state.error)) throw this.state.error;
			return null;
		}
		return (
			<Fragment key={this.state.generation}>
				{this.props.children(this.state.generation)}
			</Fragment>
		);
	}
}

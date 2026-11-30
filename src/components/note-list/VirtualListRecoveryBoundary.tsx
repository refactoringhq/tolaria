import { Component, Fragment, type ReactNode } from "react";

/** Remounts allowed in a row before the boundary stays empty. */
export const MAX_VIRTUAL_LIST_RECOVERIES = 3;
/** How long a remounted list must stay up before it gets its remounts back. */
export const VIRTUAL_LIST_RECOVERY_RESET_MS = 2000;

interface VirtualListRecoveryBoundaryProps {
	children: ReactNode;
}

interface VirtualListRecoveryBoundaryState {
	failed: boolean;
	/** Bumped on each remount, so the list mounts fresh. */
	generation: number;
	recoveries: number;
}

function canRemount(state: VirtualListRecoveryBoundaryState): boolean {
	return state.failed && state.recoveries < MAX_VIRTUAL_LIST_RECOVERIES;
}

function isUpAfterRemount(state: VirtualListRecoveryBoundaryState): boolean {
	return !state.failed && state.recoveries > 0;
}

/**
 * Keeps a render loop in the virtualized note list (React's "Maximum update depth exceeded",
 * TOL-483) inside the list: it renders nothing for one frame, then mounts the list again instead
 * of taking the whole app to the error screen.
 */
export class VirtualListRecoveryBoundary extends Component<
	VirtualListRecoveryBoundaryProps,
	VirtualListRecoveryBoundaryState
> {
	state: VirtualListRecoveryBoundaryState = {
		failed: false,
		generation: 0,
		recoveries: 0,
	};

	private recoveryFrame: number | null = null;
	private resetTimer: number | null = null;

	static getDerivedStateFromError(): Partial<VirtualListRecoveryBoundaryState> {
		return { failed: true };
	}

	componentDidCatch() {
		this.cancelReset();
		this.scheduleRecovery();
	}

	componentDidUpdate() {
		this.scheduleRecovery();
		this.scheduleReset();
	}

	componentWillUnmount() {
		if (this.recoveryFrame !== null)
			window.cancelAnimationFrame(this.recoveryFrame);
		this.cancelReset();
	}

	private scheduleRecovery() {
		if (!canRemount(this.state) || this.recoveryFrame !== null) return;
		this.recoveryFrame = window.requestAnimationFrame(() => {
			this.recoveryFrame = null;
			this.setState((current) => ({
				failed: false,
				generation: current.generation + 1,
				recoveries: current.recoveries + 1,
			}));
		});
	}

	private scheduleReset() {
		if (!isUpAfterRemount(this.state) || this.resetTimer !== null) return;
		this.resetTimer = window.setTimeout(() => {
			this.resetTimer = null;
			this.setState({ recoveries: 0 });
		}, VIRTUAL_LIST_RECOVERY_RESET_MS);
	}

	private cancelReset() {
		if (this.resetTimer === null) return;
		window.clearTimeout(this.resetTimer);
		this.resetTimer = null;
	}

	render() {
		if (this.state.failed) return null;
		return (
			<Fragment key={this.state.generation}>{this.props.children}</Fragment>
		);
	}
}

import { MissingImage } from "@/components/MissingImage";
import { SandboxStageFrame } from "./SandboxFrameShell.tsx";
import type { ControlMap } from "./sandboxBridge.ts";

/** What stands in a shared note for a picture that can't be shown, with text around it (TOL-659). */
export function MissingImageHarness({ controls }: { controls: ControlMap }) {
	const isDescribed = controls.isDescribed !== false;
	return (
		<SandboxStageFrame layout="centered">
			<div className="grid w-full max-w-xl gap-3 rounded-lg bg-[var(--surface-editor)] p-6 text-sm leading-6">
				<p>We start at seven and take the route over the pass.</p>
				<MissingImage description={isDescribed ? "The route on the map" : ""} />
				<p>Lunch is at the hut. Bring water and something warm.</p>
			</div>
		</SandboxStageFrame>
	);
}

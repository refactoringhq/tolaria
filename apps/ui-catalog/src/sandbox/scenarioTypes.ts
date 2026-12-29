import type { ReactNode } from "react";
import type { ControlDefinition, ControlMap } from "./sandboxBridge.ts";

export interface SandboxStorySpec {
	readonly id: string;
	readonly controls: readonly ControlDefinition[];
	readonly render: (controls: ControlMap) => ReactNode;
}

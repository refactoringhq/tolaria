import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "../../../../src/index.css";
import { SandboxApp } from "./SandboxApp.tsx";

const root = document.getElementById("sandbox-root");
if (!root) {
	throw new Error("Missing #sandbox-root element");
}

createRoot(root).render(
	<StrictMode>
		<SandboxApp />
	</StrictMode>,
);

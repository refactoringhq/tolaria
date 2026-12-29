import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./sandbox.css";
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

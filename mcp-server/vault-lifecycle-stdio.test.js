import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import WebSocket from "ws";

const MCP_SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
let activeVault;
let attachedVault;
let configDir;
let fixtureRoot;

before(async () => {
	fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "tolaria-mcp-fixture-"));
	activeVault = path.join(fixtureRoot, "active");
	attachedVault = path.join(fixtureRoot, "attached");
	await Promise.all([mkdir(activeVault), mkdir(attachedVault)]);
	configDir = await mkdtemp(path.join(os.tmpdir(), "tolaria-mcp-config-"));
	const registryDir = path.join(configDir, "com.tolaria.app");
	await mkdir(registryDir, { recursive: true });
	await writeFile(
		path.join(registryDir, "vaults.json"),
		JSON.stringify({
			vaults: [{ label: "Active", path: activeVault, mounted: true }],
		}),
	);
	await writeFile(
		path.join(registryDir, "mcp-allowed-roots.json"),
		JSON.stringify([fixtureRoot]),
	);
});

after(async () => {
	await Promise.all(
		[fixtureRoot, configDir].map((target) =>
			rm(target, { recursive: true, force: true }),
		),
	);
});

describe("stdio vault lifecycle", () => {
	it("attaches and lists a vault through the same MCP connection", async () => {
		const transport = new StdioClientTransport({
			command: process.execPath,
			args: ["index.js"],
			cwd: MCP_SERVER_DIR,
			env: {
				...process.env,
				VAULT_PATH: activeVault,
				WS_UI_PORT: "65534",
				XDG_CONFIG_HOME: configDir,
			},
			stderr: "pipe",
		});
		const client = new Client(
			{ name: "tolaria-vault-lifecycle-test", version: "0.0.0" },
			{ capabilities: {} },
		);

		try {
			await client.connect(transport);
			const attached = await client.callTool({
				name: "attach_vault",
				arguments: { path: attachedVault, label: "Attached Through MCP" },
			});
			const listed = await client.callTool({
				name: "list_vaults",
				arguments: {},
			});
			const canonicalAttachedPath = await realpath(attachedVault);

			assert.equal(
				JSON.parse(attached.content[0].text).path,
				canonicalAttachedPath,
			);
			assert.deepEqual(
				JSON.parse(listed.content[0].text).vaults.map((vault) => vault.path),
				[activeVault, canonicalAttachedPath],
			);
		} finally {
			await client.close();
		}
	});
});

describe("tool WebSocket bridge folder permissions", () => {
	it("rejects outside and symlinked attach requests from a client without Origin", async () => {
		const bridgeState = await startNoOriginBridge();
		let socket;
		try {
			socket = await connectWithoutOrigin(bridgeState.port);
			await assertBridgeFolderAccessRejected(socket, bridgeState);
		} finally {
			socket?.close();
			await stopBridge(bridgeState.bridge);
			await rm(bridgeState.outsideVault, { recursive: true, force: true });
		}
	});
});

async function startNoOriginBridge() {
	const outsideVault = await mkdtemp(
		path.join(os.tmpdir(), "tolaria-mcp-outside-"),
	);
	const linkPath = path.join(fixtureRoot, "outside-link");
	const configPath = path.join(configDir, "com.tolaria.app", "vaults.json");
	const rootsPath = path.join(
		configDir,
		"com.tolaria.app",
		"mcp-allowed-roots.json",
	);
	await symlink(outsideVault, linkPath);
	await writeFile(rootsPath, JSON.stringify([]));
	const port = await allocatePort();
	const bridge = spawn(process.execPath, ["ws-bridge.js"], {
		cwd: MCP_SERVER_DIR,
		env: {
			...process.env,
			VAULT_PATH: activeVault,
			VAULT_PATHS: "",
			WS_PORT: String(port),
			WS_UI_PORT: "0",
			XDG_CONFIG_HOME: configDir,
		},
		stdio: "ignore",
	});
	return Object.fromEntries([
		["bridge", bridge],
		["configPath", configPath],
		["linkPath", linkPath],
		["outsideVault", outsideVault],
		["port", port],
	]);
}

async function allocatePort() {
	const portServer = createServer();
	await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
	const address = portServer.address();
	assert.ok(address && typeof address === "object");
	const port = address.port;
	await new Promise((resolve, reject) =>
		portServer.close((error) => (error ? reject(error) : resolve())),
	);
	return port;
}

async function assertBridgeFolderAccessRejected(socket, bridgeState) {
	const outsideResult = await requestTool(socket, "attach_vault", {
		path: bridgeState.outsideVault,
	});
	const symlinkResult = await requestTool(socket, "attach_vault", {
		path: bridgeState.linkPath,
	});
	const readResult = await requestTool(socket, "read_note", {
		path: "note/private.md",
		vaultPath: bridgeState.outsideVault,
	});
	assert.match(outsideResult.error, /outside the allowed roots/i);
	assert.match(symlinkResult.error, /outside the allowed roots/i);
	assert.match(readResult.error, /not active|available vault/i);
	const vaults = JSON.parse(
		await readFile(bridgeState.configPath, "utf-8"),
	).vaults;
	assert.equal(vaults.length, 2);
	assert.deepEqual(
		vaults.map((vault) => [vault.label, vault.path, vault.mounted]),
		[
			["Active", activeVault, true],
			["Attached Through MCP", attachedVault, true],
		],
	);
	for (const vault of vaults) {
		assert.deepEqual(Object.keys(vault).sort(), ["label", "mounted", "path"]);
	}
}

async function stopBridge(bridge) {
	if (bridge.exitCode !== null || bridge.signalCode !== null) return;
	bridge.kill("SIGTERM");
	await new Promise((resolve) => bridge.once("exit", resolve));
}

async function connectWithoutOrigin(port) {
	let lastError;
	for (let attempt = 0; attempt < 30; attempt += 1) {
		const socket = new WebSocket(`ws://localhost:${port}`);
		try {
			await new Promise((resolve, reject) => {
				socket.once("open", resolve);
				socket.once("error", reject);
			});
			return socket;
		} catch (error) {
			lastError = error;
			socket.terminate();
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
	}
	throw lastError;
}

let requestSequence = 0;

function requestTool(socket, tool, args) {
	requestSequence += 1;
	const id = `${tool}-${requestSequence}`;
	return new Promise((resolve, reject) => {
		const onMessage = (raw) => {
			const message = JSON.parse(raw.toString());
			if (message.id !== id) return;
			socket.off("message", onMessage);
			resolve(message);
		};
		socket.on("message", onMessage);
		socket.send(JSON.stringify({ id, tool, args }), (error) => {
			if (error) reject(error);
		});
	});
}

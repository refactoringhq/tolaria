import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import url from "node:url";
import * as mcpClient from "@modelcontextprotocol/sdk/client/index.js";
import * as mcpStdio from "@modelcontextprotocol/sdk/client/stdio.js";

const MCP_SERVER_DIR = path.dirname(url.fileURLToPath(import.meta.url));
const mkdir = fs.mkdir;
const mkdtemp = fs.mkdtemp;
const realpath = fs.realpath;
const rm = fs.rm;
const writeFile = fs.writeFile;
let activeVault;
let attachedVault;
let outsideVault;
let configDir;

test.before(async () => {
	activeVault = await mkdtemp(path.join(os.tmpdir(), "tolaria-mcp-active-"));
	attachedVault = await mkdtemp(
		path.join(os.tmpdir(), "tolaria-mcp-attached-"),
	);
	outsideVault = await mkdtemp(path.join(os.tmpdir(), "tolaria-mcp-outside-"));
	configDir = await mkdtemp(path.join(os.tmpdir(), "tolaria-mcp-config-"));
	await mkdir(path.join(configDir, "com.tolaria.app"));
	await writeFile(
		path.join(configDir, "com.tolaria.app", "settings.json"),
		JSON.stringify({ mcp_allowed_roots: [attachedVault] }),
	);
});

test.after(async () => {
	await Promise.all(
		[activeVault, attachedVault, outsideVault, configDir].map((target) =>
			rm(target, { recursive: true, force: true }),
		),
	);
});

async function withMcpClient(run) {
	const transport = new mcpStdio.StdioClientTransport({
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
	const client = new mcpClient.Client(
		{ name: "tolaria-vault-lifecycle-test", version: "0.0.0" },
		{ capabilities: {} },
	);
	try {
		await client.connect(transport);
		await run(client);
	} finally {
		await client.close();
	}
}

test.describe("stdio vault lifecycle", () => {
	test.it(
		"attaches and lists a vault through the same MCP connection",
		async () => {
			await withMcpClient(async (client) => {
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
			});
		},
	);

	test.it(
		"refuses to attach a folder outside the roots set in the desktop settings",
		async () => {
			await withMcpClient(async (client) => {
				const result = await client.callTool({
					name: "attach_vault",
					arguments: { path: outsideVault },
				});

				assert.equal(result.isError, true);
				assert.match(
					result.content[0].text,
					/outside the folders Tolaria allows/i,
				);

				const readResult = await client.callTool({
					name: "get_note",
					arguments: { path: "welcome.md", vaultPath: outsideVault },
				});

				assert.equal(readResult.isError, true);
				assert.match(
					readResult.content[0].text,
					/vault is not active in Tolaria/i,
				);
			});
		},
	);
});

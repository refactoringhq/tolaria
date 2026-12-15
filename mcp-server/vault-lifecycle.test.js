import assert from "node:assert/strict";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	readlink,
	realpath,
	rm,
	stat,
	symlink,
	writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { attachVault, cloneVault } from "./vault-lifecycle.js";

describe("vault lifecycle", () => {
	it("attaches an existing folder without changing the active vault", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "tolaria-vault-attach-"));
		const configPath = path.join(root, "config", "vaults.json");
		const activePath = path.join(root, "Active");
		const attachedPath = path.join(root, "Attached");
		await mkdir(activePath);
		await mkdir(attachedPath);
		await mkdir(path.dirname(configPath), { recursive: true });
		await writeFile(
			configPath,
			JSON.stringify({
				vaults: [{ label: "Active", path: activePath, mounted: true }],
				active_vault: activePath,
				default_workspace_path: activePath,
				hidden_defaults: [],
			}),
		);

		try {
			const entry = await attachVault(
				{ path: attachedPath, label: "Attached" },
				{
					configPath,
					allowedRoots: [root],
				},
			);
			const registry = JSON.parse(await readFile(configPath, "utf-8"));
			const canonicalAttachedPath = await realpath(attachedPath);
			assert.deepEqual(entry, {
				label: "Attached",
				path: canonicalAttachedPath,
				mounted: true,
			});
			assert.equal(registry.active_vault, activePath);
			assert.deepEqual(registry.vaults, [
				{ label: "Active", path: activePath, mounted: true },
				entry,
			]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("rejects attaching a path nested inside a registered vault", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "tolaria-vault-nested-"));
		const configPath = path.join(root, "vaults.json");
		const activePath = path.join(root, "Active");
		const nestedPath = path.join(activePath, "nested");
		await mkdir(nestedPath, { recursive: true });
		await writeFile(
			configPath,
			JSON.stringify({ vaults: [{ label: "Active", path: activePath }] }),
		);
		await writeFile(
			path.join(root, "mcp-allowed-roots.json"),
			JSON.stringify([activePath]),
		);

		try {
			await assert.rejects(
				() => attachVault({ path: nestedPath }, { configPath }),
				/inside registered vault/i,
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("rejects paths outside allowed roots without changing the registry", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "tolaria-vault-roots-"));
		const allowedRoot = path.join(root, "allowed");
		const outsidePath = path.join(root, "outside");
		const configPath = path.join(root, "vaults.json");
		await mkdir(allowedRoot);
		await mkdir(outsidePath);
		const original = { vaults: [{ label: "Existing", path: allowedRoot }] };
		await writeFile(configPath, JSON.stringify(original));
		await writeFile(
			path.join(root, "mcp-allowed-roots.json"),
			JSON.stringify([allowedRoot]),
		);

		try {
			await assert.rejects(
				() => attachVault({ path: outsidePath }, { configPath }),
				/outside the allowed roots/i,
			);
			assert.deepEqual(
				JSON.parse(await readFile(configPath, "utf-8")),
				original,
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("rejects symlinks and traversal that resolve outside allowed roots", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-symlink-"),
		);
		const allowedRoot = path.join(root, "allowed");
		const outsidePath = path.join(root, "outside");
		const linkPath = path.join(allowedRoot, "link");
		const configPath = path.join(root, "vaults.json");
		await mkdir(allowedRoot);
		await mkdir(outsidePath);
		await symlink(outsidePath, linkPath);
		await writeFile(configPath, JSON.stringify({ vaults: [] }));
		await writeFile(
			path.join(root, "mcp-allowed-roots.json"),
			JSON.stringify([allowedRoot]),
		);

		try {
			await assert.rejects(
				() => attachVault({ path: linkPath }, { configPath }),
				/outside the allowed roots/i,
			);
			await assert.rejects(
				() =>
					attachVault(
						{ path: path.join(allowedRoot, "..", "outside") },
						{ configPath },
					),
				/outside the allowed roots/i,
			);
			assert.deepEqual(
				JSON.parse(await readFile(configPath, "utf-8")).vaults,
				[],
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("fails closed when no allowed roots are configured", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-no-roots-"),
		);
		const candidatePath = path.join(root, "candidate");
		const configPath = path.join(root, "vaults.json");
		await mkdir(candidatePath);
		await writeFile(configPath, JSON.stringify({ vaults: [] }));

		try {
			await assert.rejects(
				() => attachVault({ path: candidatePath }, { configPath }),
				/outside the allowed roots/i,
			);
			assert.deepEqual(
				JSON.parse(await readFile(configPath, "utf-8")).vaults,
				[],
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("uses the current allowed roots after the user changes them", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-root-change-"),
		);
		const firstRoot = path.join(root, "first");
		const secondRoot = path.join(root, "second");
		const candidatePath = path.join(secondRoot, "candidate");
		const configPath = path.join(root, "vaults.json");
		await mkdir(firstRoot);
		await mkdir(candidatePath, { recursive: true });
		await writeFile(configPath, JSON.stringify({ vaults: [] }));
		const allowedRootsPath = path.join(root, "mcp-allowed-roots.json");
		await writeFile(allowedRootsPath, JSON.stringify([firstRoot]));

		try {
			await assert.rejects(
				() => attachVault({ path: candidatePath }, { configPath }),
				/outside the allowed roots/i,
			);
			await writeFile(allowedRootsPath, JSON.stringify([secondRoot]));
			await attachVault({ path: candidatePath }, { configPath });
			await writeFile(allowedRootsPath, JSON.stringify([]));
			await assert.rejects(
				() => attachVault({ path: candidatePath }, { configPath }),
				/outside the allowed roots/i,
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("registers a cloned repository only after clone succeeds", async () => {
		const root = await mkdtemp(path.join(os.tmpdir(), "tolaria-vault-clone-"));
		const configPath = path.join(root, "config", "vaults.json");
		const destinationPath = path.join(root, "new-parent", "nested", "Cloned");
		const cloneRepository = async (_remoteUrl, targetPath) => {
			await mkdir(path.join(targetPath, ".git"));
		};

		try {
			const entry = await cloneVault(
				{
					remoteUrl: "https://example.com/team/vault.git",
					destinationPath,
				},
				{ configPath, cloneRepository, allowedRoots: [root] },
			);
			const registry = JSON.parse(await readFile(configPath, "utf-8"));
			assert.equal(entry.label, "Cloned");
			assert.equal(entry.path, destinationPath);
			assert.deepEqual(registry.vaults, [entry]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("rejects dangling symlink clone destinations before cloning", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-clone-link-"),
		);
		const allowedRoot = path.join(root, "allowed");
		const outsideRoot = path.join(root, "outside");
		const configPath = path.join(root, "config", "vaults.json");
		const destinationPath = path.join(allowedRoot, "Vault");
		const outsideTarget = path.join(outsideRoot, "missing-vault");
		let cloneCalled = false;

		try {
			await mkdir(allowedRoot);
			await mkdir(outsideRoot);
			await symlink(outsideTarget, destinationPath);
			await assert.rejects(
				() =>
					cloneVault(
						{
							remoteUrl: "https://example.com/team/vault.git",
							destinationPath,
						},
						{
							configPath,
							allowedRoots: [allowedRoot],
							cloneRepository: async () => {
								cloneCalled = true;
							},
						},
					),
				/outside the allowed roots|symlink|already exists/i,
			);
			assert.equal(cloneCalled, false);
			assert.equal(await readlink(destinationPath), outsideTarget);
			await assert.rejects(() => readFile(configPath, "utf-8"), {
				code: "ENOENT",
			});
			await assert.rejects(() => stat(outsideTarget), { code: "ENOENT" });
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("does not create clone parents through a symlink outside allowed roots", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-clone-parent-link-"),
		);
		const allowedRoot = path.join(root, "safe");
		const outsideRoot = path.join(root, "outside");
		const linkedParent = path.join(root, "safe-link");
		const destinationPath = path.join(linkedParent, "new", "Vault");
		let cloneCalled = false;

		try {
			await mkdir(allowedRoot);
			await mkdir(outsideRoot);
			await symlink(outsideRoot, linkedParent);
			await assert.rejects(
				() =>
					cloneVault(
						{
							remoteUrl: "https://example.com/team/vault.git",
							destinationPath,
						},
						{
							configPath: path.join(root, "config", "vaults.json"),
							allowedRoots: [allowedRoot],
							cloneRepository: async () => {
								cloneCalled = true;
							},
						},
					),
				/outside the allowed roots/i,
			);
			assert.equal(cloneCalled, false);
			await assert.rejects(() => stat(path.join(outsideRoot, "new")), {
				code: "ENOENT",
			});
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});

	it("rejects a missing allowed root that becomes an outside symlink", async () => {
		const root = await mkdtemp(
			path.join(os.tmpdir(), "tolaria-vault-clone-missing-root-link-"),
		);
		const allowedRoot = path.join(root, "allowed");
		const outsideRoot = path.join(root, "outside");
		const destinationPath = path.join(allowedRoot, "nested", "Vault");
		let cloneCalled = false;

		try {
			await mkdir(outsideRoot);
			await assert.rejects(
				() =>
					cloneVault(
						{
							remoteUrl: "https://example.com/team/vault.git",
							destinationPath,
						},
						{
							configPath: path.join(root, "config", "vaults.json"),
							allowedRoots: [allowedRoot],
							createDirectory: async (targetPath, options) => {
								await symlink(outsideRoot, allowedRoot);
								await mkdir(targetPath, options);
							},
							cloneRepository: async () => {
								cloneCalled = true;
							},
						},
					),
				/outside the allowed roots/i,
			);
			assert.equal(cloneCalled, false);
			assert.deepEqual(await readdir(path.join(outsideRoot, "nested")), []);
			await assert.rejects(
				() => stat(path.join(outsideRoot, "nested", "Vault")),
				{ code: "ENOENT" },
			);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	});
});

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import * as remotePolicy from "./clone-remote-policy.js";
import * as lifecycle from "./vault-lifecycle.js";

const after = test.after;
const before = test.before;
const describe = test.describe;
const it = test.it;
const access = fs.access;
const mkdir = fs.mkdir;
const mkdtemp = fs.mkdtemp;
const readFile = fs.readFile;
const realpath = fs.realpath;
const rename = fs.rename;
const rm = fs.rm;
const symlink = fs.symlink;
const writeFile = fs.writeFile;
const gitHonorsAddressPinning = remotePolicy.gitHonorsAddressPinning;
const attachVault = lifecycle.attachVault;
const cloneVault = lifecycle.cloneVault;

const PUBLIC_ADDRESS = "140.82.121.3";
let root;
let allowedRoot;
let outsideRoot;
let configPath;

before(async () => {
	root = await realpath(
		await mkdtemp(path.join(os.tmpdir(), "tolaria-vault-policy-")),
	);
	allowedRoot = path.join(root, "Allowed");
	outsideRoot = path.join(root, "Outside");
	configPath = path.join(root, "config", "vaults.json");
	await mkdir(allowedRoot, { recursive: true });
	await mkdir(outsideRoot, { recursive: true });
});

after(async () => {
	await rm(root, { recursive: true, force: true });
});

function publicLookup() {
	return Promise.resolve([{ address: PUBLIC_ADDRESS, family: 4 }]);
}

function cloneSpy() {
	const spy = { calls: [], pinnings: [] };
	spy.cloneRepository = async (remoteUrl, targetPath, pinning) => {
		spy.calls.push(remoteUrl);
		spy.pinnings.push(pinning);
		await mkdir(path.join(targetPath, ".git"));
	};
	return spy;
}

function policyOptions(overrides = {}) {
	return Object.assign(
		{
			configPath: configPath,
			allowedRoots: [allowedRoot],
			lookupHost: publicLookup,
		},
		overrides,
	);
}

async function exists(target) {
	try {
		await access(target);
		return true;
	} catch {
		return false;
	}
}

async function registeredPaths() {
	try {
		return JSON.parse(await readFile(configPath, "utf-8")).vaults.map(
			(entry) => entry.path,
		);
	} catch {
		return [];
	}
}

async function assertCloneRejected(args, options, pattern) {
	const spy = cloneSpy();
	await assert.rejects(
		() =>
			cloneVault(args, { ...options, cloneRepository: spy.cloneRepository }),
		pattern,
	);
	assert.deepEqual(spy.calls, [], "git clone must not start");
	assert.equal(
		await exists(args.destinationPath),
		false,
		"no destination folder is created",
	);
	assert.ok(
		!(await registeredPaths()).includes(args.destinationPath),
		"no vault is registered",
	);
}

describe("clone_vault destination roots", () => {
	it("rejects a destination outside the configured allowed roots before Git starts", async () => {
		const destinationPath = path.join(outsideRoot, "Nested", "Vault");
		await assertCloneRejected(
			{ remoteUrl: "https://github.com/team/vault.git", destinationPath },
			policyOptions(),
			/outside the folders Tolaria allows/i,
		);
		assert.equal(await exists(path.join(outsideRoot, "Nested")), false);
	});

	it("rejects a destination whose parent folder is a symlink pointing outside the allowed roots", async () => {
		const linkPath = path.join(allowedRoot, "escape-link");
		await symlink(outsideRoot, linkPath, "dir");
		await assertCloneRejected(
			{
				remoteUrl: "https://github.com/team/vault.git",
				destinationPath: path.join(linkPath, "Vault"),
			},
			policyOptions(),
			/outside the folders Tolaria allows/i,
		);
		assert.equal(await exists(path.join(outsideRoot, "Vault")), false);
	});

	it("refuses to publish the clone when its parent folder is swapped for a symlink during the clone", async () => {
		const parentPath = path.join(allowedRoot, "Swapped");
		const movedPath = path.join(root, "Swapped-original");
		const destinationPath = path.join(parentPath, "Vault");
		const cloneRepository = async (_remoteUrl, targetPath) => {
			await mkdir(path.join(targetPath, ".git"));
			await rename(parentPath, movedPath);
			// The swapped-in folder holds a same-named staging folder, so a blind rename would succeed outside the root.
			await mkdir(path.join(outsideRoot, path.basename(targetPath), ".git"), {
				recursive: true,
			});
			await symlink(outsideRoot, parentPath, "dir");
		};
		await assert.rejects(
			() =>
				cloneVault(
					{ remoteUrl: "https://github.com/team/vault.git", destinationPath },
					Object.assign(policyOptions(), { cloneRepository: cloneRepository }),
				),
			/changed while cloning/i,
		);
		assert.equal(await exists(path.join(outsideRoot, "Vault")), false);
		assert.ok(!(await registeredPaths()).includes(destinationPath));
	});

	it("uses the Documents folder as the only root when the user configured none", async () => {
		const homeDir = path.join(root, "home");
		const settingsPath = path.join(root, "empty-settings.json");
		await mkdir(path.join(homeDir, "Documents"), { recursive: true });
		await writeFile(settingsPath, JSON.stringify({ mcp_allowed_roots: null }));
		const options = {
			configPath,
			settingsPath,
			homeDir,
			lookupHost: publicLookup,
		};

		await assertCloneRejected(
			{
				remoteUrl: "https://github.com/team/vault.git",
				destinationPath: path.join(homeDir, "Elsewhere", "Vault"),
			},
			options,
			/outside the folders Tolaria allows/i,
		);
		const spy = cloneSpy();
		const entry = await cloneVault(
			{
				remoteUrl: "https://github.com/team/vault.git",
				destinationPath: path.join(homeDir, "Documents", "Default Vault"),
			},
			{ ...options, cloneRepository: spy.cloneRepository },
		);
		assert.equal(entry.path, path.join(homeDir, "Documents", "Default Vault"));
	});

	it("reads the allowed roots the user set in the desktop settings file", async () => {
		const settingsPath = path.join(root, "settings.json");
		await writeFile(
			settingsPath,
			JSON.stringify({ mcp_allowed_roots: [allowedRoot] }),
		);
		const spy = cloneSpy();
		const destinationPath = path.join(allowedRoot, "From Settings");
		const entry = await cloneVault(
			{ remoteUrl: "https://github.com/team/vault.git", destinationPath },
			{
				configPath,
				settingsPath,
				homeDir: path.join(root, "home"),
				lookupHost: publicLookup,
				cloneRepository: spy.cloneRepository,
			},
		);
		assert.equal(entry.path, destinationPath);

		await assertCloneRejected(
			{
				remoteUrl: "https://github.com/team/vault.git",
				destinationPath: path.join(root, "home", "Documents", "Not Allowed"),
			},
			{
				configPath,
				settingsPath,
				homeDir: path.join(root, "home"),
				lookupHost: publicLookup,
			},
			/outside the folders Tolaria allows/i,
		);
	});

	it("clones a public https repository into an allowed root and registers it", async () => {
		const spy = cloneSpy();
		const destinationPath = path.join(allowedRoot, "Public Vault");
		const entry = await cloneVault(
			{
				remoteUrl:
					"https://github.com/refactoringhq/tolaria-getting-started.git",
				destinationPath,
			},
			{ ...policyOptions(), cloneRepository: spy.cloneRepository },
		);
		assert.deepEqual(spy.calls, [
			"https://github.com/refactoringhq/tolaria-getting-started.git",
		]);
		assert.equal(entry.path, destinationPath);
		assert.ok((await registeredPaths()).includes(destinationPath));
	});
});

describe("attach_vault roots", () => {
	it("rejects attaching a folder outside the allowed roots", async () => {
		await assert.rejects(
			() => attachVault({ path: outsideRoot }, policyOptions()),
			/outside the folders Tolaria allows/i,
		);
		assert.ok(!(await registeredPaths()).includes(outsideRoot));
	});

	it("rejects an absolute path that traverses outside an allowed root", async () => {
		const traversalPath = path.join(
			allowedRoot,
			"..",
			path.basename(outsideRoot),
		);
		await assert.rejects(
			() => attachVault({ path: traversalPath }, policyOptions()),
			/outside the folders Tolaria allows/i,
		);
		assert.ok(!(await registeredPaths()).includes(outsideRoot));
	});

	it("uses the latest allowed roots saved in desktop settings", async () => {
		const settingsPath = path.join(root, "attach-settings.json");
		const options = {
			configPath,
			settingsPath,
			homeDir: path.join(root, "home"),
		};
		const attachArgs = { path: outsideRoot, label: "Allowed by settings" };

		await writeFile(settingsPath, JSON.stringify({ mcp_allowed_roots: [] }));
		await assert.rejects(
			() => attachVault(attachArgs, options),
			/outside the folders Tolaria allows/i,
		);

		await writeFile(
			settingsPath,
			JSON.stringify({ mcp_allowed_roots: [outsideRoot] }),
		);
		await attachVault(attachArgs, options);

		await writeFile(settingsPath, JSON.stringify({ mcp_allowed_roots: [] }));
		await assert.rejects(
			() => attachVault(attachArgs, options),
			/outside the folders Tolaria allows/i,
		);
		assert.ok((await registeredPaths()).includes(outsideRoot));
	});

	it("accepts a folder whose name starts with two dots inside a root", async () => {
		const dottedPath = path.join(allowedRoot, "..dotted");
		await mkdir(dottedPath);
		const entry = await attachVault({ path: dottedPath }, policyOptions());
		assert.equal(entry.path, dottedPath);
	});

	it("rejects attaching a symlink inside a root that points outside it", async () => {
		const linkPath = path.join(allowedRoot, "attach-escape");
		await symlink(outsideRoot, linkPath, "dir");
		await assert.rejects(
			() => attachVault({ path: linkPath }, policyOptions()),
			/outside the folders Tolaria allows/i,
		);
	});
});

describe("clone_vault remote URLs", () => {
	it("rejects file:// URLs", async () => {
		await assertCloneRejected(
			{
				remoteUrl: `file://${outsideRoot}`,
				destinationPath: path.join(allowedRoot, "File Url"),
			},
			policyOptions(),
			/https or ssh/i,
		);
	});

	it("rejects local repository paths", async () => {
		for (const remoteUrl of [
			outsideRoot,
			"./relative-repo",
			"../relative-repo",
			"C:/Users/repo",
		]) {
			await assertCloneRejected(
				{ remoteUrl, destinationPath: path.join(allowedRoot, "Local Path") },
				policyOptions(),
				/https or ssh/i,
			);
		}
	});

	it("rejects option-like and ext:: URLs", async () => {
		for (const remoteUrl of [
			"--upload-pack=touch /tmp/pwned",
			"-oProxyCommand=id",
			"ext::sh -c id",
			"fd::17",
		]) {
			await assertCloneRejected(
				{ remoteUrl, destinationPath: path.join(allowedRoot, "Option") },
				policyOptions(),
				/https or ssh/i,
			);
		}
	});

	it("rejects local and private network addresses before any request is sent", async () => {
		let requests = 0;
		const server = http.createServer((_request, response) => {
			requests += 1;
			response.end();
		});
		await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
		const port = server.address().port;
		const remoteUrls = [
			`http://127.0.0.1:${port}/`,
			`https://127.0.0.1:${port}/repo.git`,
			"http://localhost/",
			"https://localhost/repo.git",
			"https://[::1]/repo.git",
			"https://169.254.169.254/latest",
			"https://10.0.0.1/repo.git",
			"https://192.168.1.10/repo.git",
			"https://172.16.0.4/repo.git",
			"https://0x7f.1/repo.git",
			"https://2130706433/repo.git",
			"https://[::ffff:127.0.0.1]/repo.git",
			"https://[fd00::1]/repo.git",
			"ssh://git@127.0.0.1/repo.git",
			"git@127.0.0.1:repo.git",
			"git@[::1]:repo.git",
			"git@localhost:repo.git",
			"ssh://git@intranet/repo.git",
		];
		try {
			for (const remoteUrl of remoteUrls) {
				await assertCloneRejected(
					{ remoteUrl, destinationPath: path.join(allowedRoot, "Private") },
					// The real system Git is the default clone function, so a request would reach the server.
					{ configPath, allowedRoots: [allowedRoot] },
					/https or ssh|local or private network/i,
				);
			}
			for (const remoteUrl of remoteUrls) {
				await assert.rejects(
					() =>
						cloneVault(
							{
								remoteUrl,
								destinationPath: path.join(allowedRoot, "Private Git"),
							},
							{ configPath, allowedRoots: [allowedRoot] },
						),
					/https or ssh|local or private network/i,
				);
			}
			assert.equal(requests, 0);
		} finally {
			await new Promise((resolve) => server.close(resolve));
		}
	});

	it("rejects public host names that resolve to a private address", async () => {
		await assertCloneRejected(
			{
				remoteUrl: "https://rebind.example.com/repo.git",
				destinationPath: path.join(allowedRoot, "Rebind"),
			},
			policyOptions({
				lookupHost: () => Promise.resolve([{ address: "10.1.2.3", family: 4 }]),
			}),
			/local or private network/i,
		);
	});

	it("pins Git to the checked address so a second DNS answer cannot redirect it", async () => {
		const spy = cloneSpy();
		await cloneVault(
			{
				remoteUrl: "https://GitHub.com:8443/team/vault.git",
				destinationPath: path.join(allowedRoot, "Pinned Https"),
			},
			Object.assign(policyOptions(), { cloneRepository: spy.cloneRepository }),
		);
		await cloneVault(
			{
				remoteUrl: "git@github.com:team/vault.git",
				destinationPath: path.join(allowedRoot, "Pinned Ssh"),
			},
			Object.assign(
				policyOptions({
					lookupHost: () =>
						Promise.resolve([{ address: "2606:50c0:8000::153", family: 6 }]),
				}),
				{ cloneRepository: spy.cloneRepository },
			),
		);
		await cloneVault(
			{
				remoteUrl: `https://${PUBLIC_ADDRESS}/team/vault.git`,
				destinationPath: path.join(allowedRoot, "Pinned Literal"),
			},
			Object.assign(policyOptions(), { cloneRepository: spy.cloneRepository }),
		);

		assert.deepEqual(spy.pinnings[0], {
			config: [`http.curloptResolve=github.com:8443:${PUBLIC_ADDRESS}`],
			env: {},
		});
		assert.deepEqual(spy.pinnings[1], {
			config: [],
			env: {
				GIT_SSH_COMMAND:
					"ssh -o HostName=2606:50c0:8000::153 -o HostKeyAlias=github.com",
			},
		});
		assert.deepEqual(spy.pinnings[2], { config: [], env: {} });
	});

	it("only trusts Git versions that honor the https address pin", () => {
		assert.equal(gitHonorsAddressPinning("git version 2.43.0\n"), true);
		assert.equal(
			gitHonorsAddressPinning("git version 2.37.1 (Apple Git-136)"),
			true,
		);
		assert.equal(gitHonorsAddressPinning("git version 3.0.0.windows.1"), true);
		assert.equal(gitHonorsAddressPinning("git version 2.36.6"), false);
		assert.equal(gitHonorsAddressPinning(""), false);
	});

	it("accepts scp-style ssh remotes on public hosts", async () => {
		const spy = cloneSpy();
		const destinationPath = path.join(allowedRoot, "Ssh Vault");
		await cloneVault(
			{ remoteUrl: "git@github.com:team/vault.git", destinationPath },
			{ ...policyOptions(), cloneRepository: spy.cloneRepository },
		);
		assert.deepEqual(spy.calls, ["git@github.com:team/vault.git"]);
	});
});

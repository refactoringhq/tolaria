import { spawn } from "node:child_process";
import { constants } from "node:fs";
import {
	access,
	lstat,
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
	appConfigFilePath,
	preferredVaultsJsonPath,
	vaultsJsonPath,
} from "./vault-path.js";

let registryWrite = Promise.resolve();

export async function attachVault(args = {}, options = {}) {
	let vaultPath = requiredAbsolutePath(args.path, "path");
	await assertDirectory(vaultPath);
	vaultPath = await realpath(vaultPath);
	return updateRegistry(vaultPath, args.label, registryPaths(options), options);
}

export async function cloneVault(args = {}, options = {}) {
	const remoteUrl = requiredString(args.remoteUrl, "remoteUrl");
	const destinationPath = requiredAbsolutePath(
		args.destinationPath,
		"destinationPath",
	);
	const cloneRepository = options.cloneRepository ?? cloneWithSystemGit;
	const createDirectory = options.createDirectory ?? mkdir;
	const paths = registryPaths(options);
	const allowedRoots = await canonicalAllowedRoots(paths, options);
	const canonicalDestination = await canonicalNewPath(destinationPath);
	assertPathWithinAllowedRoots(canonicalDestination, allowedRoots);
	await assertCloneDestinationAvailable(destinationPath);
	const canonicalParent = await canonicalNewPath(path.dirname(destinationPath));
	assertPathWithinAllowedRoots(canonicalParent, allowedRoots);
	await createDirectory(canonicalParent, { recursive: true });
	const actualParent = await realpath(canonicalParent);
	assertPathWithinAllowedRoots(actualParent, allowedRoots);
	const actualDestination = path.join(
		actualParent,
		path.basename(destinationPath),
	);
	assertPathWithinAllowedRoots(actualDestination, allowedRoots);
	const temporaryPath = await mkdtemp(
		path.join(
			actualParent,
			`.${path.basename(destinationPath)}.tolaria-clone-`,
		),
	);
	try {
		await cloneRepository(remoteUrl, temporaryPath);
		await rename(temporaryPath, actualDestination);
	} catch (error) {
		await rm(temporaryPath, { recursive: true, force: true });
		throw error;
	}
	const realDestination = await realpath(actualDestination);
	await assertAllowedPath(realDestination, paths, options);
	return updateRegistry(realDestination, args.label, paths, options);
}

function registryPaths(options) {
	const paths = options.configPath
		? [
				["readPath", options.configPath],
				["writePath", options.configPath],
				[
					"allowedRootsPath",
					options.allowedRootsPath ??
						path.join(
							path.dirname(options.configPath),
							"mcp-allowed-roots.json",
						),
				],
			]
		: [
				["readPath", vaultsJsonPath()],
				["writePath", preferredVaultsJsonPath()],
				["allowedRootsPath", appConfigFilePath("mcp-allowed-roots.json")],
			];
	return Object.fromEntries(paths);
}

async function updateRegistry(vaultPath, requestedLabel, paths, options) {
	const readPath = paths.readPath;
	const writePath = paths.writePath;
	const operation = registryWrite.then(async () => {
		const registry = await readRegistry(readPath);
		await assertAllowedPath(vaultPath, paths, options);
		await assertNotNested(vaultPath, registry.vaults);
		const existing = registry.vaults.find(
			(entry) => normalizedPath(entry.path) === normalizedPath(vaultPath),
		);
		if (existing) return existing;

		const entry = {
			label: requiredString(
				requestedLabel,
				"label",
				path.basename(vaultPath) || vaultPath,
			),
			path: vaultPath,
			mounted: true,
		};
		await writeRegistry(writePath, {
			...registry,
			vaults: [...registry.vaults, entry],
		});
		return entry;
	});
	registryWrite = operation.catch(() => {});
	return operation;
}

async function assertAllowedPath(candidatePath, paths, options) {
	const canonicalRoots = await canonicalAllowedRoots(paths, options);
	assertPathWithinAllowedRoots(candidatePath, canonicalRoots);
}

async function canonicalAllowedRoots(paths, options) {
	const configuredRoots = Array.isArray(options.allowedRoots)
		? options.allowedRoots
		: await readAllowedRoots(paths.allowedRootsPath);
	const roots = Array.isArray(configuredRoots) ? configuredRoots : [];
	return Promise.all(
		roots
			.filter((root) => typeof root === "string" && path.isAbsolute(root))
			.map(canonicalPath),
	);
}

function assertPathWithinAllowedRoots(candidatePath, canonicalRoots) {
	if (!canonicalRoots.some((root) => isSameOrInside(root, candidatePath))) {
		throw new Error(
			`Vault path is outside the allowed roots: ${candidatePath}`,
		);
	}
}

function parseAllowedRoots(content) {
	const parsed = JSON.parse(content);
	return Array.isArray(parsed) ? parsed : [];
}

function mapAllowedRootsReadError(error) {
	if (error.code === "ENOENT") return [];
	throw new Error(`Could not read MCP allowed folders: ${error.message}`);
}

async function readAllowedRoots(configPath) {
	return readFile(configPath, "utf-8")
		.then(parseAllowedRoots)
		.catch(mapAllowedRootsReadError);
}

async function canonicalNewPath(candidatePath) {
	const missingSegments = [path.basename(candidatePath)];
	let existingPath = path.dirname(candidatePath);
	while (true) {
		try {
			const canonicalExistingPath = await realpath(existingPath);
			return path.join(canonicalExistingPath, ...missingSegments);
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
			const parentPath = path.dirname(existingPath);
			if (parentPath === existingPath) throw error;
			missingSegments.unshift(path.basename(existingPath));
			existingPath = parentPath;
		}
	}
}

function normalizeRegistry(parsed) {
	return Object.fromEntries([
		...Object.entries(parsed),
		["vaults", Array.isArray(parsed.vaults) ? parsed.vaults : []],
		[
			"hidden_defaults",
			Array.isArray(parsed.hidden_defaults) ? parsed.hidden_defaults : [],
		],
	]);
}

function emptyRegistry() {
	return Object.fromEntries([
		["vaults", []],
		["active_vault", null],
		["hidden_defaults", []],
	]);
}

function mapRegistryReadError(error) {
	if (error.code === "ENOENT") return emptyRegistry();
	throw new Error(`Could not read Tolaria vault registry: ${error.message}`);
}

async function readRegistry(configPath) {
	return readFile(configPath, "utf-8")
		.then((content) => JSON.parse(content))
		.then(normalizeRegistry)
		.catch(mapRegistryReadError);
}

async function writeRegistry(configPath, registry) {
	await mkdir(path.dirname(configPath), { recursive: true });
	const temporaryPath = `${configPath}.${process.pid}.tmp`;
	await writeFile(temporaryPath, `${JSON.stringify(registry, null, 2)}\n`, {
		encoding: "utf-8",
		mode: 0o600,
	});
	await rename(temporaryPath, configPath);
}

async function assertNotNested(vaultPath, entries) {
	for (const entry of entries) {
		if (typeof entry?.path !== "string") continue;
		const registeredPath = await canonicalPath(entry.path);
		const candidatePath = normalizedPath(vaultPath);
		if (registeredPath === candidatePath) continue;
		if (
			isInside(registeredPath, candidatePath) ||
			isInside(candidatePath, registeredPath)
		) {
			throw new Error(
				`Vault path is inside registered vault or contains one: ${vaultPath}`,
			);
		}
	}
}

async function canonicalPath(value) {
	return realpath(value).catch(() => normalizedPath(value));
}

function isInside(parentPath, candidatePath) {
	const relative = path.relative(parentPath, candidatePath);
	return (
		Boolean(relative) &&
		!relative.startsWith("..") &&
		!path.isAbsolute(relative)
	);
}

function isSameOrInside(parentPath, candidatePath) {
	return (
		normalizedPath(parentPath) === normalizedPath(candidatePath) ||
		isInside(parentPath, candidatePath)
	);
}

function normalizedPath(value) {
	return path.resolve(value);
}

function assertDirectory(vaultPath) {
	return stat(vaultPath)
		.then((info) =>
			info.isDirectory()
				? access(vaultPath, constants.R_OK)
				: Promise.reject(new Error("not a directory")),
		)
		.catch((error) =>
			Promise.reject(
				new Error(
					`Vault folder is not an accessible directory: ${error.message}`,
				),
			),
		);
}

function rejectExistingCloneDestination(destinationPath) {
	throw new Error(`Clone destination already exists: ${destinationPath}`);
}

function ignoreMissingCloneDestination(error) {
	return error.code === "ENOENT" ? undefined : Promise.reject(error);
}

async function assertCloneDestinationAvailable(destinationPath) {
	await lstat(destinationPath).then(
		() => rejectExistingCloneDestination(destinationPath),
		ignoreMissingCloneDestination,
	);
}

function cloneWithSystemGit(remoteUrl, destinationPath) {
	return new Promise((resolve, reject) => {
		const child = spawn("git", ["clone", "--", remoteUrl, destinationPath], {
			env: {
				...process.env,
				GIT_TERMINAL_PROMPT: "0",
				SSH_ASKPASS_REQUIRE: "never",
			},
			stdio: ["ignore", "ignore", "pipe"],
			windowsHide: true,
		});
		let stderr = "";
		child.stderr.setEncoding("utf-8");
		child.stderr.on("data", (chunk) => {
			stderr += chunk;
		});
		child.once("error", (error) =>
			reject(new Error(`Could not start git clone: ${error.message}`)),
		);
		child.once("close", (code) => {
			if (code === 0) resolve();
			else
				reject(
					new Error(
						`Git clone failed: ${stderr.trim() || `exit code ${code}`}`,
					),
				);
		});
	});
}

function requiredAbsolutePath(value, name) {
	const candidate = requiredString(value, name);
	if (!path.isAbsolute(candidate))
		throw new Error(`${name} must be an absolute path`);
	return path.resolve(candidate);
}

function requiredString(value, name, fallback = "") {
	const candidate = typeof value === "string" ? value.trim() : "";
	if (candidate) return candidate;
	if (fallback) return fallback;
	throw new Error(`${name} is required`);
}

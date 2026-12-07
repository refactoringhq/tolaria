import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import nodePath from "node:path";

const appConfigPolicy =
	typeof require === "function"
		? require("./app-config-policy.json")
		: createRequire(import.meta.url)("./app-config-policy.json");

const APP_CONFIG_DIR = appConfigPolicy.current_namespace;
const APP_CONFIG_FILES = Object.freeze(appConfigPolicy.files);

function parseVaultPathList(rawValue) {
	if (!rawValue?.trim()) return [];

	try {
		const parsed = JSON.parse(rawValue);
		if (Array.isArray(parsed))
			return parsed.filter((value) => typeof value === "string");
	} catch (error) {
		if (error instanceof SyntaxError) return [];
		throw error;
	}

	return [];
}

function uniqueVaultPaths(paths) {
	const seen = new Set();
	const unique = [];
	for (const path of paths) {
		const trimmed = path.trim();
		if (!trimmed || seen.has(trimmed)) continue;
		seen.add(trimmed);
		unique.push(trimmed);
	}
	return unique;
}

function absolutePath(path) {
	return typeof path === "string" && nodePath.isAbsolute(path) ? path : null;
}

function defaultXdgConfigHome(platformName, homeDir) {
	if (platformName === "win32") return null;
	return absolutePath(homeDir) ? nodePath.join(homeDir, ".config") : null;
}

function platformConfigDir(env, platformName, homeDir) {
	if (platformName === "darwin")
		return nodePath.join(homeDir, "Library", "Application Support");
	if (platformName === "win32") {
		return (
			absolutePath(env.APPDATA) || nodePath.join(homeDir, "AppData", "Roaming")
		);
	}
	return (
		absolutePath(env.XDG_CONFIG_HOME) ||
		defaultXdgConfigHome(platformName, homeDir)
	);
}

export function appConfigBaseDirs({
	env = process.env,
	homeDir = os.homedir(),
	platformName = os.platform(),
	platformDir = platformConfigDir(env, platformName, homeDir),
} = {}) {
	const primary =
		absolutePath(env.XDG_CONFIG_HOME) ||
		defaultXdgConfigHome(platformName, homeDir) ||
		platformDir;
	const dirs = primary ? [primary] : [];
	if (platformDir && platformDir !== primary) dirs.push(platformDir);
	return dirs;
}

function namespaceDir(namespace) {
	if (namespace === "current") return APP_CONFIG_DIR;
	if (namespace === "legacy") return appConfigPolicy.legacy_namespace;
	throw new Error(`Unknown app config namespace: ${namespace}`);
}

function preferredAppConfigPath(configDir, fileName) {
	return nodePath.join(configDir, APP_CONFIG_DIR, fileName);
}

export function preferredVaultsJsonPath({
	configDir,
	configDirs = configDir ? [configDir] : appConfigBaseDirs(),
} = {}) {
	return preferredAppConfigPath(configDirs[0], APP_CONFIG_FILES.vaults);
}

function existingOrPreferredAppConfigPath(configDirs, fileName) {
	for (const configDir of configDirs) {
		for (const namespace of appConfigPolicy.namespace_read_order) {
			const candidate = nodePath.join(
				configDir,
				namespaceDir(namespace),
				fileName,
			);
			if (existsSync(candidate)) return candidate;
		}
	}

	return preferredAppConfigPath(configDirs[0], fileName);
}

export function appConfigFilePath(
	fileName,
	{
		configDir,
		configDirs = configDir ? [configDir] : appConfigBaseDirs(),
	} = {},
) {
	return existingOrPreferredAppConfigPath(configDirs, fileName);
}

export function vaultsJsonPath({
	configDir,
	configDirs = configDir ? [configDir] : appConfigBaseDirs(),
} = {}) {
	return existingOrPreferredAppConfigPath(configDirs, APP_CONFIG_FILES.vaults);
}

function pushUniquePath(paths, value) {
	const path = typeof value === "string" ? value.trim() : "";
	if (!path || paths.includes(path)) return;
	paths.push(path);
}

function expandHomePath(value, homeDir) {
	const path = typeof value === "string" ? value.trim() : "";
	if (!path || !absolutePath(homeDir)) return path;
	if (path === "~") return homeDir;
	if (path.startsWith("~/") || path.startsWith("~\\")) {
		return nodePath.join(homeDir, path.slice(2));
	}
	return path;
}

function comparableVaultPath(path) {
	return nodePath.resolve(path);
}

function aiAccessOffPaths(list, homeDir) {
	const offPaths = new Set();
	for (const vault of list?.vaults ?? []) {
		if (vault?.aiAccess !== "off") continue;
		const path = expandHomePath(vault?.path, homeDir);
		if (path) offPaths.add(comparableVaultPath(path));
	}
	return offPaths;
}

function withoutAiAccessOff(paths, offPaths) {
	return paths.filter((path) => !offPaths.has(comparableVaultPath(path)));
}

function activeVaultPathsFromList(list, homeDir) {
	const paths = [];
	pushUniquePath(paths, expandHomePath(list?.active_vault, homeDir));

	for (const vault of list?.vaults ?? []) {
		if (vault?.mounted === false) continue;
		pushUniquePath(paths, expandHomePath(vault?.path, homeDir));
	}

	return withoutAiAccessOff(paths, aiAccessOffPaths(list, homeDir));
}

function readVaultList(options) {
	const filePath = vaultsJsonPath(options);
	if (!existsSync(filePath)) return null;
	return JSON.parse(readFileSync(filePath, "utf-8"));
}

export function configuredVaultPaths(options = {}) {
	const list = readVaultList(options);
	if (!list) return [];

	return activeVaultPathsFromList(list, options.homeDir ?? os.homedir());
}

function envVaultPathsWithAiAccess(envPaths, options) {
	const list = readVaultList(options);
	if (!list) return envPaths;

	const allowed = withoutAiAccessOff(
		envPaths,
		aiAccessOffPaths(list, options.homeDir ?? os.homedir()),
	);
	if (allowed.length > 0) return allowed;
	throw new Error(
		"AI access is turned off for the requested vault. Change it in Tolaria Settings to use MCP tools there.",
	);
}

export function requireVaultPaths(env = process.env, options = {}) {
	const vaultPaths = uniqueVaultPaths([
		env.VAULT_PATH?.trim() ?? "",
		...parseVaultPathList(env.VAULT_PATHS),
	]);
	if (vaultPaths.length > 0)
		return envVaultPathsWithAiAccess(vaultPaths, options);

	const configuredPaths = configuredVaultPaths(options);
	if (configuredPaths.length > 0) return configuredPaths;
	throw new Error(
		"VAULT_PATH is required. Open a vault in Tolaria before starting MCP tools.",
	);
}

export function requireVaultPath(env = process.env, options = {}) {
	return requireVaultPaths(env, options)[0];
}

/**
 * Shared secret for the local MCP WebSocket bridges (ports 9710 and 9711).
 *
 * Tolaria creates a random token on every app launch, passes it to
 * ws-bridge.js through TOLARIA_BRIDGE_TOKEN and writes it to a file in its
 * config folder that only the current user can read. Clients send the token
 * as the `token` query parameter; the bridges reject every client without it.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import nodeModule from 'node:module'
import nodePath from 'node:path'
import * as vaultPaths from './vault-path.js'

const appConfigPolicy = typeof require === 'function'
  ? require('./app-config-policy.json')
  : nodeModule.createRequire(import.meta.url)('./app-config-policy.json')

export const BRIDGE_TOKEN_ENV = 'TOLARIA_BRIDGE_TOKEN'
export const BRIDGE_TOKEN_FILE_ENV = 'TOLARIA_BRIDGE_TOKEN_FILE'
export const BRIDGE_TOKEN_FILE_NAME = 'mcp-bridge-token'
export const BRIDGE_TOKEN_PARAM = 'token'
const APP_CONFIG_NAMESPACE_ENV = 'TOLARIA_APP_CONFIG_NAMESPACE'
const readFileSync = fs.readFileSync

function appConfigNamespace(env) {
  const requested = env[APP_CONFIG_NAMESPACE_ENV]?.trim()
  return requested === appConfigPolicy.development_namespace
    ? appConfigPolicy.development_namespace
    : appConfigPolicy.current_namespace
}

/** Every place Tolaria may have written the token file, most likely first. */
export function bridgeTokenFilePaths({ env = process.env, configDirs } = {}) {
  const explicit = env[BRIDGE_TOKEN_FILE_ENV]?.trim()
  if (explicit) return [explicit]

  const namespace = appConfigNamespace(env)
  const dirs = configDirs ?? vaultPaths.appConfigBaseDirs({ env })
  return dirs.map(dir => nodePath.join(dir, namespace, BRIDGE_TOKEN_FILE_NAME))
}

function readTokenFile(filePath) {
  let token = null
  try {
    token = readFileSync(filePath, 'utf-8').trim()
  } catch {
    token = null
  }
  return token || null
}

/** The token a bridge client should send, or null when Tolaria is not running. */
export function readBridgeToken(options = {}) {
  const env = options.env ?? process.env
  const fromEnv = env[BRIDGE_TOKEN_ENV]?.trim()
  if (fromEnv) return fromEnv

  for (const filePath of bridgeTokenFilePaths({ ...options, env })) {
    const token = readTokenFile(filePath)
    if (token) return token
  }
  return null
}

export function bridgeUrlWithToken(url, token) {
  if (!token) return url
  const withToken = new URL(url)
  withToken.searchParams.set(BRIDGE_TOKEN_PARAM, token)
  return withToken.toString()
}

/** Reads the token from a WebSocket upgrade request path such as `/?token=…`. */
export function bridgeRequestToken(requestUrl) {
  let token = null
  try {
    token = new URL(requestUrl ?? '/', 'ws://localhost').searchParams.get(BRIDGE_TOKEN_PARAM)
  } catch {
    token = null
  }
  return token
}

function digest(value) {
  return crypto.createHash('sha256').update(value, 'utf-8').digest()
}

/** Constant-time comparison; a missing expected token never matches. */
export function bridgeTokensMatch(expected, provided) {
  if (!expected || !provided) return false
  return crypto.timingSafeEqual(digest(expected), digest(provided))
}

import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import * as vaultPaths from './vault-path.js'

const ALLOWED_ROOTS_SETTING = 'mcp_allowed_roots'
const existsSync = fs.existsSync
const readFileSync = fs.readFileSync
const realpath = fsPromises.realpath

/**
 * The folders AI clients may attach or clone vaults into. The user edits them
 * in the desktop app's settings; with none configured, only the Documents
 * folder is allowed. No MCP tool can change this list.
 */
export function allowedVaultRoots(options = {}) {
  if (Array.isArray(options.allowedRoots)) return options.allowedRoots
  const homeDir = options.homeDir ?? os.homedir()
  const configured = configuredRoots(options.settingsPath ?? vaultPaths.appConfigFilePath('settings.json'), homeDir)
  return configured.length > 0 ? configured : [path.join(homeDir, 'Documents')]
}

/**
 * Resolves symlinks in the longest existing part of `targetPath` and returns
 * the resulting real path when it sits inside one of the allowed roots.
 */
export async function requireAllowedVaultPath(targetPath, options = {}) {
  const candidate = await canonicalPath(targetPath)
  const roots = await Promise.all(allowedVaultRoots(options).map(canonicalPath))
  if (roots.some(root => isSameOrInside(root, candidate))) return candidate
  throw new Error(
    `${targetPath} is outside the folders Tolaria allows AI clients to use. Add a parent folder in Tolaria Settings > AI Agents.`,
  )
}

function configuredRoots(settingsPath, homeDir) {
  if (!existsSync(settingsPath)) return []
  let settings
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf-8'))
  } catch (error) {
    throw new Error(`Could not read Tolaria settings: ${error.message}`)
  }
  const roots = settings?.[ALLOWED_ROOTS_SETTING]
  if (!Array.isArray(roots)) return []
  return roots
    .map(root => expandHome(root, homeDir))
    .filter(root => root && path.isAbsolute(root))
}

function expandHome(value, homeDir) {
  const root = typeof value === 'string' ? value.trim() : ''
  if (root === '~') return homeDir
  if (root.startsWith('~/') || root.startsWith('~\\')) return path.join(homeDir, root.slice(2))
  return root
}

async function canonicalPath(targetPath) {
  const missingSegments = []
  let current = path.resolve(targetPath)
  for (;;) {
    try {
      return path.join(await realpath(current), ...missingSegments)
    } catch (error) {
      const parent = path.dirname(current)
      if (error.code !== 'ENOENT' || parent === current) throw error
      missingSegments.unshift(path.basename(current))
      current = parent
    }
  }
}

function isSameOrInside(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

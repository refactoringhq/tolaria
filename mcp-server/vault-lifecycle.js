import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import childProcess from 'node:child_process'
import path from 'node:path'
import * as remotePolicy from './clone-remote-policy.js'
import * as allowedRoots from './vault-allowed-roots.js'
import * as vaultPaths from './vault-path.js'

const access = fsPromises.access
const mkdir = fsPromises.mkdir
const mkdtemp = fsPromises.mkdtemp
const readFile = fsPromises.readFile
const realpath = fsPromises.realpath
const rename = fsPromises.rename
const rm = fsPromises.rm
const stat = fsPromises.stat
const writeFile = fsPromises.writeFile

const NO_PINNING = Object.freeze({ config: [], env: {} })
let registryWrite = Promise.resolve()

export async function attachVault(args = {}, options = {}) {
  let vaultPath = requiredAbsolutePath(args.path, 'path')
  await assertDirectory(vaultPath)
  vaultPath = await allowedRoots.requireAllowedVaultPath(await realpath(vaultPath), options)
  return updateRegistry(vaultPath, args.label, registryPaths(options))
}

export async function cloneVault(args = {}, options = {}) {
  const destinationPath = await allowedRoots.requireAllowedVaultPath(
    requiredAbsolutePath(args.destinationPath, 'destinationPath'),
    options,
  )
  const remote = await remotePolicy.approvedCloneRemote(requiredString(args.remoteUrl, 'remoteUrl'), options)
  const cloneRepository = options.cloneRepository ?? cloneWithSystemGit
  const parentPath = path.dirname(destinationPath)
  await assertCloneDestinationAvailable(destinationPath)
  await mkdir(parentPath, { recursive: true })
  await assertParentUnchanged(parentPath, options)
  const temporaryPath = await mkdtemp(path.join(parentPath, `.${path.basename(destinationPath)}.tolaria-clone-`))
  try {
    await cloneRepository(remote.url, temporaryPath, remote.pinning)
    await assertParentUnchanged(parentPath, options)
    await rename(temporaryPath, destinationPath)
  } catch (error) {
    await rm(temporaryPath, { recursive: true, force: true })
    throw error
  }
  await assertPublishedAt(destinationPath)
  return updateRegistry(destinationPath, args.label, registryPaths(options))
}

// The parent was resolved before any folder existed; a symlink swapped in since then must not redirect the clone.
async function assertParentUnchanged(parentPath, options) {
  const resolvedPath = await realpath(parentPath)
  if (resolvedPath !== parentPath) throw new Error(`Clone destination folder changed while cloning: ${parentPath}`)
  await allowedRoots.requireAllowedVaultPath(resolvedPath, options)
}

// Fails closed if a swap between the last check and the rename moved the clone elsewhere.
async function assertPublishedAt(destinationPath) {
  const publishedPath = await realpath(destinationPath)
  if (publishedPath === destinationPath) return
  await rm(publishedPath, { recursive: true, force: true })
  throw new Error(`Clone destination folder changed while cloning: ${destinationPath}`)
}

function registryPaths(options) {
  if (options.configPath) return { readPath: options.configPath, writePath: options.configPath }
  return { readPath: vaultPaths.vaultsJsonPath(), writePath: vaultPaths.preferredVaultsJsonPath() }
}

async function updateRegistry(vaultPath, requestedLabel, { readPath, writePath }) {
  const operation = registryWrite.then(async () => {
    const registry = await readRegistry(readPath)
    await assertNotNested(vaultPath, registry.vaults)
    const existing = registry.vaults.find(entry => normalizedPath(entry.path) === normalizedPath(vaultPath))
    if (existing) return existing

    const entry = {
      label: requiredString(requestedLabel, 'label', path.basename(vaultPath) || vaultPath),
      path: vaultPath,
      mounted: true,
    }
    await writeRegistry(writePath, { ...registry, vaults: [...registry.vaults, entry] })
    return entry
  })
  registryWrite = operation.catch(() => {})
  return operation
}

async function readRegistry(configPath) {
  try {
    const parsed = JSON.parse(await readFile(configPath, 'utf-8'))
    return {
      ...parsed,
      vaults: Array.isArray(parsed.vaults) ? parsed.vaults : [],
      hidden_defaults: Array.isArray(parsed.hidden_defaults) ? parsed.hidden_defaults : [],
    }
  } catch (error) {
    if (error.code === 'ENOENT') return { vaults: [], active_vault: null, hidden_defaults: [] }
    throw new Error(`Could not read Tolaria vault registry: ${error.message}`)
  }
}

async function writeRegistry(configPath, registry) {
  await mkdir(path.dirname(configPath), { recursive: true })
  const temporaryPath = `${configPath}.${process.pid}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(registry, null, 2)}\n`, { encoding: 'utf-8', mode: 0o600 })
  await rename(temporaryPath, configPath)
}

async function assertNotNested(vaultPath, entries) {
  for (const entry of entries) {
    if (typeof entry?.path !== 'string') continue
    const registeredPath = await canonicalPath(entry.path)
    const candidatePath = normalizedPath(vaultPath)
    if (registeredPath === candidatePath) continue
    if (isInside(registeredPath, candidatePath) || isInside(candidatePath, registeredPath)) {
      throw new Error(`Vault path is inside registered vault or contains one: ${vaultPath}`)
    }
  }
}

async function canonicalPath(value) {
  try {
    return await realpath(value)
  } catch {
    return normalizedPath(value)
  }
}

function isInside(parentPath, candidatePath) {
  const relative = path.relative(parentPath, candidatePath)
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function normalizedPath(value) {
  return path.resolve(value)
}

async function assertDirectory(vaultPath) {
  try {
    const info = await stat(vaultPath)
    if (!info.isDirectory()) throw new Error('not a directory')
    await access(vaultPath, fs.constants.R_OK)
  } catch (error) {
    throw new Error(`Vault folder is not an accessible directory: ${error.message}`)
  }
}

async function assertCloneDestinationAvailable(destinationPath) {
  try {
    await access(destinationPath)
    throw new Error(`Clone destination already exists: ${destinationPath}`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

// Redirects could lead Git to a private address that the remote check never saw.
function gitCloneArgs(remoteUrl, destinationPath, pinning) {
  const config = ['http.followRedirects=false', ...pinning.config]
  return [...config.flatMap(entry => ['-c', entry]), 'clone', '--', remoteUrl, destinationPath]
}

async function cloneWithSystemGit(remoteUrl, destinationPath, pinning = NO_PINNING) {
  if (pinning.config.length > 0 && !remotePolicy.gitHonorsAddressPinning(await systemGitVersion())) {
    throw new Error('Cloning over https needs Git 2.37 or later, so Tolaria can pin the checked address. Update Git, or use an ssh remote.')
  }
  return runGitClone(remoteUrl, destinationPath, pinning)
}

function systemGitVersion() {
  return new Promise(resolve => {
    childProcess.execFile('git', ['--version'], { windowsHide: true }, (error, stdout) => resolve(error ? '' : stdout))
  })
}

function runGitClone(remoteUrl, destinationPath, pinning) {
  return new Promise((resolve, reject) => {
    const child = childProcess.spawn('git', gitCloneArgs(remoteUrl, destinationPath, pinning), {
      env: {
        ...process.env,
        ...pinning.env,
        GIT_ALLOW_PROTOCOL: 'https:ssh',
        GIT_TERMINAL_PROMPT: '0',
        SSH_ASKPASS_REQUIRE: 'never',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })
    let stderr = ''
    child.stderr.setEncoding('utf-8')
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', error => reject(new Error(`Could not start git clone: ${error.message}`)))
    child.once('close', code => {
      if (code === 0) resolve()
      else reject(new Error(`Git clone failed: ${stderr.trim() || `exit code ${code}`}`))
    })
  })
}

function requiredAbsolutePath(value, name) {
  const candidate = requiredString(value, name)
  if (!path.isAbsolute(candidate)) throw new Error(`${name} must be an absolute path`)
  return path.resolve(candidate)
}

function requiredString(value, name, fallback = '') {
  const candidate = typeof value === 'string' ? value.trim() : ''
  if (candidate) return candidate
  if (fallback) return fallback
  throw new Error(`${name} is required`)
}

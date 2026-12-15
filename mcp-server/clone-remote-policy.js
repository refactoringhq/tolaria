import dns from 'node:dns/promises'
import net from 'node:net'

const APPROVED_URL_PROTOCOLS = new Set(['https:', 'ssh:'])
const URL_SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//
const TRANSPORT_HELPER_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*::/
const SCP_REMOTE_PATTERN = /^(?:([^@/:[\]]+)@)?(\[[^\]]+\]|[^@/:[\]]+):(.+)$/
const WHITESPACE_OR_BACKSLASH_PATTERN = /[\s\\]/
const OPTION_LIKE_PATTERN = /^-/
// Whitespace, backslashes or control characters, an option-like value, or a <transport>:: helper such as ext::.
const UNSAFE_REMOTE_CHECKS = [
  value => WHITESPACE_OR_BACKSLASH_PATTERN.test(value),
  hasControlCharacter,
  value => OPTION_LIKE_PATTERN.test(value),
  value => TRANSPORT_HELPER_PATTERN.test(value),
]
const SCP_REMOTE = Object.freeze({ protocol: 'ssh:', port: '' })
const LOCAL_NAME_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa']

const BLOCKED_IPV4_SUBNETS = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
]
const BLOCKED_IPV6_SUBNETS = [
  ['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64],
  ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10],
  ['fec0::', 10], ['ff00::', 8],
]

// Separate lists: one BlockList would test IPv4 addresses against ::ffff:0:0/96 and block them all.
const blockedAddresses = {
  ipv4: blockList(BLOCKED_IPV4_SUBNETS, 'ipv4'),
  ipv6: blockList(BLOCKED_IPV6_SUBNETS, 'ipv6'),
}

/**
 * Returns the remote URL to hand to Git, or throws when it is not an https/ssh
 * remote on a public host. Host names are resolved so a public-looking name
 * that points at a local or private address is rejected too.
 */
export async function approvedCloneRemote(remoteUrl, { lookupHost = lookupAllAddresses } = {}) {
  const remote = parseNetworkRemote(remoteUrl)
  const address = await publicAddressFor(remote.host, lookupHost)
  return Object.freeze({ url: remote.gitUrl, pinning: gitAddressPinning(remote, address) })
}

/**
 * Git config and environment that make Git connect to the address Tolaria
 * checked, so a second DNS answer (DNS rebinding) cannot send it elsewhere.
 */
function gitAddressPinning(remote, address) {
  const host = canonicalHost(remote.host)
  if (net.isIP(host)) return Object.freeze({ config: [], env: {} })
  if (remote.protocol === 'https:') {
    const curlAddress = net.isIP(address) === 6 ? `[${address}]` : address
    return Object.freeze({ config: [`http.curloptResolve=${host}:${remote.port || 443}:${curlAddress}`], env: {} })
  }
  return Object.freeze({
    config: [],
    env: { GIT_SSH_COMMAND: `ssh -o HostName=${address} -o HostKeyAlias=${host}` },
  })
}

const CURL_RESOLVE_MIN_GIT_VERSION = [2, 37]

/** Git ignores http.curloptResolve before 2.37, so https pinning needs at least that version. */
export function gitHonorsAddressPinning(gitVersionOutput) {
  const match = /git version (\d+)\.(\d+)/.exec(gitVersionOutput)
  if (!match) return false
  const major = Number(match[1])
  const minor = Number(match[2])
  const [minMajor, minMinor] = CURL_RESOLVE_MIN_GIT_VERSION
  return major > minMajor || (major === minMajor && minor >= minMinor)
}

function parseNetworkRemote(remoteUrl) {
  if (UNSAFE_REMOTE_CHECKS.some(isUnsafe => isUnsafe(remoteUrl))) throw unsupportedRemote()
  return URL_SCHEME_PATTERN.test(remoteUrl) ? parseUrlRemote(remoteUrl) : parseScpRemote(remoteUrl)
}

function hasControlCharacter(value) {
  return [...value].some(character => {
    const codePoint = character.codePointAt(0)
    return codePoint < 0x20 || codePoint === 0x7f
  })
}

function parsedUrl(text) {
  try {
    return new URL(text)
  } catch {
    return null
  }
}

function parseUrlRemote(remoteUrl) {
  const url = parsedUrl(remoteUrl)
  if (!url || !APPROVED_URL_PROTOCOLS.has(url.protocol) || !url.hostname) throw unsupportedRemote()
  return remoteParts(url.hostname, url.href, url)
}

function parseScpRemote(remoteUrl) {
  const match = SCP_REMOTE_PATTERN.exec(remoteUrl) ?? []
  const user = match[1] ?? ''
  const host = match[2] ?? ''
  if (!isScpHost(host) || OPTION_LIKE_PATTERN.test(user)) throw unsupportedRemote()
  return remoteParts(host, remoteUrl, SCP_REMOTE)
}

function remoteParts(host, gitUrl, url) {
  return Object.freeze({ host, gitUrl, protocol: url.protocol, port: url.port })
}

// A single letter before the colon is a Windows drive, not a host.
function isScpHost(host) {
  return host.length > 1 && !OPTION_LIKE_PATTERN.test(host)
}

async function publicAddressFor(rawHost, lookupHost) {
  const host = canonicalHost(rawHost)
  if (net.isIP(host)) {
    assertPublicAddress(host)
    return host
  }
  if (isLocalName(host)) throw privateNetworkRemote(rawHost)
  const addresses = (await resolvedAddresses(host, lookupHost)).map(entry => entry.address)
  for (const address of addresses) assertPublicAddress(address, rawHost)
  return addresses[0]
}

function canonicalHost(rawHost) {
  const unbracketed = rawHost.replace(/^\[(.*)\]$/, '$1')
  if (net.isIP(unbracketed) === 6) return unbracketed.toLowerCase()
  // The WHATWG parser turns numeric shorthands such as 0x7f.1 or 2130706433 into dotted IPv4.
  const url = parsedUrl(`http://${unbracketed}/`)
  if (!url) throw unsupportedRemote()
  return url.hostname.replace(/\.$/, '')
}

function isLocalName(host) {
  if (!host.includes('.') || host === 'localhost') return true
  return LOCAL_NAME_SUFFIXES.some(suffix => host.endsWith(suffix))
}

async function resolvedAddresses(host, lookupHost) {
  let addresses
  try {
    addresses = await lookupHost(host)
  } catch (error) {
    throw new Error(`Could not resolve the remote host ${host}: ${error.message}`)
  }
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new Error(`Could not resolve the remote host ${host}`)
  }
  return addresses
}

function assertPublicAddress(address, displayHost = address) {
  const family = net.isIP(address) === 6 ? 'ipv6' : 'ipv4'
  if (blockedAddresses[family].check(address, family)) throw privateNetworkRemote(displayHost)
}

function blockList(subnets, family) {
  const list = new net.BlockList()
  for (const [network, prefix] of subnets) list.addSubnet(network, prefix, family)
  return list
}

function lookupAllAddresses(host) {
  return dns.lookup(host, { all: true, verbatim: true })
}

function unsupportedRemote() {
  return new Error('remoteUrl must be an https or ssh Git remote on a public host. Local paths, file:// URLs and other transports are not allowed.')
}

function privateNetworkRemote(host) {
  return new Error(`remoteUrl points to a local or private network address (${host}). Tolaria only clones from public hosts.`)
}

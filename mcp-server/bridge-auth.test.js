import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import * as bridgeAuth from './bridge-auth.js'

const mkdir = fs.mkdir
const mkdtemp = fs.mkdtemp
const rm = fs.rm
const writeFile = fs.writeFile
const describe = test.describe
const it = test.it
const before = test.before
const after = test.after
const bridgeRequestToken = bridgeAuth.bridgeRequestToken
const bridgeTokenFilePaths = bridgeAuth.bridgeTokenFilePaths
const bridgeTokensMatch = bridgeAuth.bridgeTokensMatch
const bridgeUrlWithToken = bridgeAuth.bridgeUrlWithToken
const readBridgeToken = bridgeAuth.readBridgeToken

let configDir

describe('bridge token helpers', () => {
  before(async () => {
    configDir = await mkdtemp(path.join(os.tmpdir(), 'tolaria-bridge-token-'))
  })

  after(async () => {
    await rm(configDir, { recursive: true, force: true })
  })

  it('matches only the exact token', () => {
    assert.equal(bridgeTokensMatch('abc123', 'abc123'), true)
    assert.equal(bridgeTokensMatch('abc123', 'abc124'), false)
    assert.equal(bridgeTokensMatch('abc123', 'abc1234'), false)
    assert.equal(bridgeTokensMatch('abc123', null), false)
    assert.equal(bridgeTokensMatch(null, null), false)
    assert.equal(bridgeTokensMatch('', ''), false)
  })

  it('round-trips the token through the bridge URL', () => {
    const url = bridgeUrlWithToken('ws://localhost:9711', 'a+b/c=')
    assert.equal(bridgeRequestToken(new URL(url).pathname + new URL(url).search), 'a+b/c=')
    assert.equal(bridgeUrlWithToken('ws://localhost:9711', null), 'ws://localhost:9711')
    assert.equal(bridgeRequestToken('/'), null)
    assert.equal(bridgeRequestToken(undefined), null)
  })

  it('looks for the token file in the Tolaria config namespace', () => {
    assert.deepEqual(bridgeTokenFilePaths({ env: {}, configDirs: [configDir] }), [
      path.join(configDir, 'com.tolaria.app', 'mcp-bridge-token'),
    ])
    assert.deepEqual(
      bridgeTokenFilePaths({ env: { TOLARIA_APP_CONFIG_NAMESPACE: 'com.tolaria.app.dev' }, configDirs: [configDir] }),
      [path.join(configDir, 'com.tolaria.app.dev', 'mcp-bridge-token')],
    )
    assert.deepEqual(
      bridgeTokenFilePaths({ env: { TOLARIA_BRIDGE_TOKEN_FILE: '/tmp/explicit-token' }, configDirs: [configDir] }),
      ['/tmp/explicit-token'],
    )
  })

  it('reads the token from the environment first, then from the token file', async () => {
    await mkdir(path.join(configDir, 'com.tolaria.app'), { recursive: true })
    await writeFile(path.join(configDir, 'com.tolaria.app', 'mcp-bridge-token'), 'from-file\n')

    assert.equal(readBridgeToken({ env: { TOLARIA_BRIDGE_TOKEN: 'from-env' }, configDirs: [configDir] }), 'from-env')
    assert.equal(readBridgeToken({ env: {}, configDirs: [configDir] }), 'from-file')
    assert.equal(readBridgeToken({ env: {}, configDirs: [path.join(configDir, 'missing')] }), null)
  })
})

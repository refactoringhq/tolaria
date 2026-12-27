import { afterEach, describe, expect, it } from 'vitest'
import {
  currentSharedVaultId,
  currentVaultBasePath,
  isPublicLinkPage,
  isSharedWithMePage,
  linkTokenFromPath,
  sharedVaultHref,
  sharedVaultIdFromPath,
  showsOthersVault,
  vaultBasePath,
} from './sharedVaultLocation'

/** A public link's token: its id and its signature. */
const TOKEN = 'mFj2-XqK3_9sWbT1uYpQ0A.R8h_3-kd'

function open(address: string) {
  window.history.replaceState(null, '', address)
}

afterEach(() => window.history.replaceState(null, '', '/'))

describe('where a shared vault opens', () => {
  it('reads the vault id from the page path', () => {
    expect(sharedVaultIdFromPath('/vaults/v_1/')).toBe('v_1')
    expect(sharedVaultIdFromPath('/vaults/v_1')).toBe('v_1')
    expect(sharedVaultIdFromPath('/')).toBeNull()
    expect(sharedVaultIdFromPath('/vaults/')).toBeNull()
    expect(sharedVaultIdFromPath('/vaults/../etc')).toBeNull()
    expect(vaultBasePath('/vaults/v_1/')).toBe('/vaults/v_1')
    expect(vaultBasePath('/')).toBe('')
  })

  it('links to the vault, or to its shared note', () => {
    expect(sharedVaultHref('v_1', null)).toBe('/vaults/v_1/')
    expect(sharedVaultHref('v_1', 'projects/alpha beta.md')).toBe('/vaults/v_1/?note=projects%2Falpha+beta.md')
  })

  it('follows the current page', () => {
    open('/vaults/v_2/?note=a.md')
    expect(currentSharedVaultId()).toBe('v_2')
    expect(currentVaultBasePath()).toBe('/vaults/v_2')
    expect(showsOthersVault()).toBe(true)
    expect(isPublicLinkPage()).toBe(false)
  })

  it('says when the page shows the own vault', () => {
    expect(currentVaultBasePath()).toBe('')
    expect([showsOthersVault(), isPublicLinkPage(), isSharedWithMePage()]).toEqual([false, false, false])
  })
})

describe('where a public link opens (TOL-637)', () => {
  it('reads the token from the page path', () => {
    expect(linkTokenFromPath(`/links/${TOKEN}/`)).toBe(TOKEN)
    expect(linkTokenFromPath(`/links/${TOKEN}`)).toBe(TOKEN)
    expect(['/links/', '/links', '/vaults/v_1/', '/links/a%2Fb/', '/'].map(linkTokenFromPath)).toEqual([null, null, null, null, null])
  })

  it('talks to the vault below the link', () => {
    open(`/links/${TOKEN}/?note=a.md`)
    expect(currentVaultBasePath()).toBe(`/links/${TOKEN}`)
    expect([showsOthersVault(), isPublicLinkPage()]).toEqual([true, true])
    expect(currentSharedVaultId()).toBeNull()
  })
})

describe('the list of what was shared with the user', () => {
  it.each(['/shared', '/shared/', '/shared?from=email'])('is at %s, which shows no vault', (address) => {
    open(address)
    expect([isSharedWithMePage(), showsOthersVault()]).toEqual([true, false])
  })
})

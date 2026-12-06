import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShareApiError } from './sharesApi'
import { isShareLink, LINK_ROLES, revokeShareLink, setShareLink, type ShareLink } from './shareLinksApi'

// TOL-431: anyone with the link may view, comment on or edit one note, until the owner revokes it.

const LINK: ShareLink = { id: 'l_1', scope: 'notes/a.md', role: 'editor', url: 'https://front.test/s/abc' }

afterEach(() => vi.unstubAllGlobals())

describe('the public links of notes', () => {
  it('offers view, comment and edit, weakest first', () => {
    expect(LINK_ROLES).toEqual(['viewer', 'commenter', 'editor'])
  })

  it('turns a link on or changes its permission with one request', async () => {
    const fetch = vi.fn(async () => Response.json({ link: LINK }))
    vi.stubGlobal('fetch', fetch)

    await expect(setShareLink({ vaultId: 'v_1', path: 'notes/a.md', role: 'editor' })).resolves.toEqual(LINK)

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/shares/links')
    expect(init).toMatchObject({ method: 'PUT', credentials: 'same-origin' })
    expect(JSON.parse(String(init.body))).toEqual({ vaultId: 'v_1', path: 'notes/a.md', role: 'editor' })
  })

  it.each(['*', '../secret.md', '/abs.md', 'a//b.md', 'image.png', ''])('never asks for a link on %j', async (path) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    const error = await setShareLink({ vaultId: 'v_1', path, role: 'viewer' }).catch((failure: unknown) => failure)
    expect((error as ShareApiError).code).toBe('invalid_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('never asks for a link of a vault id that is not one', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    const error = await setShareLink({ vaultId: '../v', path: 'a.md', role: 'viewer' }).catch((failure: unknown) => failure)
    expect((error as ShareApiError).code).toBe('invalid_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('revokes a link by id', async () => {
    const fetch = vi.fn(async () => Response.json({ revoked: true }))
    vi.stubGlobal('fetch', fetch)

    await revokeShareLink('l/1')

    expect(fetch.mock.calls[0]).toEqual(['/api/shares/links/l%2F1', expect.objectContaining({ method: 'DELETE' })])
  })

  it('refuses an answer that is not a link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ link: { id: 'l_1', role: 'owner' } })))

    const error = await setShareLink({ vaultId: 'v_1', path: 'notes/a.md', role: 'viewer' }).catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(ShareApiError)
    expect((error as ShareApiError).code).toBe('failed')
  })

  it('tells a link apart from anything else', () => {
    expect(isShareLink(LINK)).toBe(true)
    expect(isShareLink({ ...LINK, scope: '*' })).toBe(false)
    expect(isShareLink({ ...LINK, url: 'javascript:alert(1)' })).toBe(false)
    expect(isShareLink(null)).toBe(false)
  })
})

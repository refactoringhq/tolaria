import { afterEach, describe, expect, it, vi } from 'vitest'
import { imitateAppleSiliconWebKit } from '../../test-utils/appleSiliconWebKit'
import { ShareApiError } from './sharesApi'
import { LINK_ROLES, revokeShareLink, setShareLink, type ShareLink } from './shareLinksApi'
import { shareLinkOf } from './shareRecords'

// TOL-431: anyone with the link may view or edit one note, until the owner turns it off.

const TITLE = 'How the plan came about'
const LINK: ShareLink = { id: 'l_1', scope: 'notes/a.md', title: TITLE, role: 'editor', url: 'https://front.test/links/abc.def/?note=notes/a.md' }

afterEach(() => vi.unstubAllGlobals())

describe('the public links of notes', () => {
  it('offers view and edit, weakest first', () => {
    expect(LINK_ROLES).toEqual(['viewer', 'editor'])
  })

  it('turns a link on or changes its permission with one request', async () => {
    const fetch = vi.fn(async () => Response.json({ link: LINK }))
    vi.stubGlobal('fetch', fetch)

    await expect(setShareLink({ path: 'notes/a.md', title: TITLE, role: 'editor' })).resolves.toEqual(LINK)

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/links')
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    expect(JSON.parse(String(init.body))).toEqual({ path: 'notes/a.md', title: TITLE, role: 'editor' })
  })

  it.each(['*', '../secret.md', '/abs.md', 'a//b.md', 'image.png', ''])('never asks for a link on %j', async (path) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)

    const error = await setShareLink({ path, title: TITLE, role: 'viewer' }).catch((failure: unknown) => failure)
    expect((error as ShareApiError).code).toBe('invalid_request')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks for a link to a note with an emoji in its file name, where WebKit misses what follows an emoji', async () => {
    imitateAppleSiliconWebKit()
    const link = { ...LINK, scope: 'notes/🔨 plan.md' }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ link })))

    await expect(setShareLink({ path: 'notes/🔨 plan.md', title: TITLE, role: 'editor' })).resolves.toEqual(link)
  })

  it('revokes a link by id', async () => {
    const fetch = vi.fn(async () => Response.json({ revoked: true }))
    vi.stubGlobal('fetch', fetch)

    await revokeShareLink('l/1')

    expect(fetch.mock.calls[0]).toEqual(['/api/links/l%2F1', expect.objectContaining({ method: 'DELETE' })])
  })

  it('refuses an answer that is not a link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ link: { id: 'l_1', role: 'owner' } })))

    const error = await setShareLink({ path: 'notes/a.md', title: TITLE, role: 'viewer' }).catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(ShareApiError)
    expect((error as ShareApiError).code).toBe('failed')
  })

  it('tells a link apart from anything else', () => {
    expect(shareLinkOf(LINK)).toEqual(LINK)
    expect(shareLinkOf({ ...LINK, scope: '*' })).toBeNull()
    expect(shareLinkOf({ ...LINK, url: 'javascript:alert(1)' })).toBeNull()
    expect(shareLinkOf({ ...LINK, role: 'owner' })).toBeNull()
    expect(shareLinkOf(null)).toBeNull()
  })

  it.each([undefined, null, 7])('knows no title when the front end says %j', (title) => {
    expect(shareLinkOf({ ...LINK, title })).toEqual({ ...LINK, title: null })
  })

  it('takes a link that once allowed comments for one that allows viewing', () => {
    expect(shareLinkOf({ ...LINK, role: 'commenter' })).toEqual({ ...LINK, role: 'viewer' })
  })
})

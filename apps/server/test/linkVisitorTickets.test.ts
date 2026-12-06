import { describe, expect, it } from 'vitest'
import { ACCESS_LINK_SUBJECT_PREFIX, type AccessGrant } from '../../../packages/protocol/src/index.ts'
import { accessTicketKey, readAccessTicket, signAccessTicket } from '../src/accessTickets.ts'
import { NOTE, TOKEN } from './accessHelpers.ts'

// TOL-431: a public link gives its visitors one note, never the vault, its listing or its owner role.

const key = accessTicketKey(TOKEN)
const now = Date.now()
const LINK_SUBJECT = `${ACCESS_LINK_SUBJECT_PREFIX}l_abc123`

function ticket(sub: string, grants: AccessGrant[]): string {
  return signAccessTicket({ v: 1, sub, grants, iat: now, exp: now + 60_000 }, key)
}

describe('link visitor tickets', () => {
  it.each([
    ['viewer', 'viewer'],
    ['editor', 'editor'],
  ] as const)('accept a %s grant on one note', (_name, role) => {
    const access = readAccessTicket(ticket(LINK_SUBJECT, [{ scope: NOTE, role }]), key, now)

    expect(access?.subject).toBe(LINK_SUBJECT)
    expect(access?.role(NOTE)).toBe(role)
    expect(access?.canRead('*')).toBe(false)
  })

  it.each([
    ['viewer on the vault', [{ scope: '*', role: 'viewer' }]],
    ['editor on the vault', [{ scope: '*', role: 'editor' }]],
    ['owner on the vault', [{ scope: '*', role: 'owner' }]],
    ['a note and the vault', [{ scope: NOTE, role: 'editor' }, { scope: '*', role: 'viewer' }]],
    ['two notes', [{ scope: NOTE, role: 'editor' }, { scope: 'welcome.md', role: 'viewer' }]],
    ['a file that is not a note', [{ scope: 'attachments/photo.png', role: 'viewer' }]],
  ] as const)('refuse %s', (_name, grants) => {
    expect(readAccessTicket(ticket(LINK_SUBJECT, [...grants]), key, now)).toBeNull()
  })

  it('leave the vault scope to named people', () => {
    const access = readAccessTicket(ticket('u_member', [{ scope: '*', role: 'editor' }]), key, now)

    expect(access?.canWrite('*')).toBe(true)
  })
})

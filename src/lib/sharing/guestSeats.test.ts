import { describe, expect, it } from 'vitest'
import { accessKindOf, guestPlaces, isKnownPerson } from './guestSeats'
import type { OutgoingShare } from './sharesApi'

// TOL-431: the whole vault takes a paid seat; named guests are free, five per paid seat.

function share(id: string, scope: string, userId: string): OutgoingShare {
  return { id, scope, role: 'editor', grantee: { userId, email: `${userId}@example.com`, github: userId } }
}

describe('members and guests', () => {
  it('calls a person with the whole vault a member, and one with notes only a guest', () => {
    const shares = [share('s1', '*', 'ana'), share('s2', 'a.md', 'ana'), share('s3', 'b.md', 'bo')]

    expect(accessKindOf(shares, 'ana')).toBe('member')
    expect(accessKindOf(shares, 'bo')).toBe('guest')
  })

  it('counts guest places from the seats the front end reports', () => {
    expect(guestPlaces({ paidSeats: 1, guestsPerSeat: 5, guests: 4 }, [])).toEqual({ used: 4, cap: 5, full: false })
    expect(guestPlaces({ paidSeats: 1, guestsPerSeat: 5, guests: 5 }, [])).toEqual({ used: 5, cap: 5, full: true })
    expect(guestPlaces({ paidSeats: 2, guestsPerSeat: 5, guests: 6 }, [])).toEqual({ used: 6, cap: 10, full: false })
  })

  it('counts distinct guests itself, against one seat, when the front end reports none', () => {
    const shares = [share('s1', 'a.md', 'bo'), share('s2', 'b.md', 'bo'), share('s3', 'a.md', 'cy'), share('s4', '*', 'ana')]

    expect(guestPlaces(null, shares)).toEqual({ used: 2, cap: 5, full: false })
  })

  it('knows a person already shared with, by GitHub login or email', () => {
    const shares = [share('s1', 'a.md', 'bo')]

    expect(isKnownPerson(shares, '@bo')).toBe(true)
    expect(isKnownPerson(shares, ' BO@example.com ')).toBe(true)
    expect(isKnownPerson(shares, 'cy@example.com')).toBe(false)
  })
})

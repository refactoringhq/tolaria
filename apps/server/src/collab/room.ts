import { Awareness, removeAwarenessStates } from 'y-protocols/awareness'
import * as Y from 'yjs'
import { awarenessMessage, receive, syncStep1, updateMessage } from '../../../../packages/protocol/src/collabWire.ts'
import type { CommitWriters } from '../commitWriters.ts'

/** One websocket of one client, as far as a room is concerned. */
export interface Peer {
  readOnly: boolean
  /** Who the commits of this peer's edits are by, and what they may open. */
  writers: CommitWriters
  send(data: Uint8Array): void
}

interface AwarenessChange {
  added: number[]
  updated: number[]
  removed: number[]
}

/** Says why a document is not acceptable, or null when it is. */
export type DocCheck = (doc: Y.Doc) => string | null

/** A peer's change that is all right and is applied next. */
export interface PeerChange {
  readonly peer: Peer
  readonly before: Y.Doc
  readonly after: Y.Doc
  /** The client ids the peer calls its own. What came with another one, somebody else wrote. */
  readonly ids: ReadonlySet<number>
}

export type ChangeListener = (change: PeerChange) => void

/** What the room keeps about a peer. */
interface Seat {
  /** The awareness client ids it announced, to withdraw them when it leaves. */
  readonly present: Set<number>
  /** Every client id it has called its own, also one an older connection of it still held. */
  readonly ids: Set<number>
}

/** A page has one id, and a new one when somebody else used its id. */
const MAX_IDS = 100

/**
 * The live document of one note and everyone connected to it. Changes from one peer are
 * applied to the server's copy and relayed to the others; so is presence. A change is first
 * tried on a scratch copy and applied only if the result passes the room's check.
 */
export class Room {
  readonly doc = new Y.Doc()
  readonly awareness = new Awareness(this.doc)
  /**
   * A copy of the document on which a peer's change is tried first. It follows every change
   * the document accepts, and is rebuilt after a change that was turned down.
   */
  private trial = new Y.Doc()
  private readonly check: DocCheck
  private readonly onChange: ChangeListener
  private readonly peers = new Map<Peer, Seat>()
  /** Peers asked for what their last change built on, and not yet heard from with a change. */
  private readonly asked = new Set<Peer>()

  constructor(check: DocCheck = () => null, onChange: ChangeListener = () => {}) {
    this.check = check
    this.onChange = onChange
    // The server takes part in the document, not in presence.
    this.awareness.setLocalState(null)
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      Y.applyUpdate(this.trial, update)
      this.broadcast(updateMessage(update), origin)
    })
    this.awareness.on('update', (change: AwarenessChange, origin: unknown) => this.relayAwareness(change, origin))
  }

  get size(): number {
    return this.peers.size
  }

  join(peer: Peer): void {
    this.peers.set(peer, { present: new Set(), ids: new Set() })
    peer.send(syncStep1(this.doc))
    const present = [...this.awareness.getStates().keys()]
    if (present.length > 0) peer.send(awarenessMessage(this.awareness, present))
  }

  /** Applies a message from a peer. Throws when the bytes are not a valid message. */
  receive(peer: Peer, data: Uint8Array): void {
    const seat = this.peers.get(peer)
    if (!seat) return
    const sender = {
      origin: peer,
      readOnly: peer.readOnly,
      accept: (update: Uint8Array) => this.accepts(peer, seat, update),
      ownsClient: (clientId: number) => this.owns(seat, clientId),
    }
    const { reply } = receive(data, this, sender)
    if (reply) peer.send(reply)
  }

  /**
   * Tries a peer's change on the copy: the document itself only ever gets changes that pass.
   * A change that builds on something the server has not seen (another tab's edit relayed out
   * of order, or a forged one) would wait inside Yjs, outside the tree the check reads, and come
   * in unchecked with whatever arrives next. Such a change is left out instead, and the peer is
   * sent a sync step 1: its step 2 carries the change together with what it builds on, and is
   * checked as a whole. The peer is asked once until a change of its is applied.
   */
  private accepts(peer: Peer, { ids }: Seat, update: Uint8Array): boolean | 'later' {
    const verdict = this.tryOnCopy(update)
    if (verdict === true) {
      this.asked.delete(peer)
      this.onChange({ peer, before: this.doc, after: this.trial, ids })
      return true
    }
    this.resetTrial()
    if (verdict === 'later' && !this.asked.has(peer)) {
      this.asked.add(peer)
      peer.send(syncStep1(this.doc))
    }
    return verdict
  }

  private tryOnCopy(update: Uint8Array): boolean | 'later' {
    try {
      Y.applyUpdate(this.trial, update)
    } catch {
      // An update that cannot be applied is turned down like one that fails the check.
      return false
    }
    const { pendingStructs, pendingDs } = this.trial.store
    if (pendingStructs || pendingDs) return 'later'
    return this.check(this.trial) === null
  }

  private resetTrial(): void {
    this.trial.destroy()
    this.trial = new Y.Doc()
    Y.applyUpdate(this.trial, Y.encodeStateAsUpdate(this.doc))
  }

  /** A peer may publish presence for any client id that neither the server nor another peer uses. */
  private owns(seat: Seat, clientId: number): boolean {
    if (clientId === this.doc.clientID) return false
    if (seat.ids.size < MAX_IDS) seat.ids.add(clientId)
    for (const other of this.peers.values()) {
      if (other !== seat && other.present.has(clientId)) return false
    }
    return true
  }

  leave(peer: Peer): void {
    const seat = this.peers.get(peer)
    if (!seat) return
    this.peers.delete(peer)
    this.asked.delete(peer)
    removeAwarenessStates(this.awareness, [...seat.present], peer)
  }

  destroy(): void {
    this.peers.clear()
    this.asked.clear()
    this.trial.destroy()
    this.awareness.destroy()
    this.doc.destroy()
  }

  private relayAwareness({ added, updated, removed }: AwarenessChange, origin: unknown): void {
    const present = this.peers.get(origin as Peer)?.present
    if (present) {
      for (const client of [...added, ...updated]) present.add(client)
      for (const client of removed) present.delete(client)
    }
    this.broadcast(awarenessMessage(this.awareness, [...added, ...updated, ...removed]), null)
  }

  /** Sends to every peer except the one the change came from, which already has it. */
  private broadcast(data: Uint8Array, origin: unknown): void {
    for (const peer of this.peers.keys()) {
      if (peer !== origin) peer.send(data)
    }
  }
}

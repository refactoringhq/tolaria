import { useCallback, useState } from 'react'
import { getSharedNotesReader } from '../lib/sharing/sharedNotesReader'
import type { VaultEntry } from '../types'
import { findRouteEntry, parseWebRoute, routeMatchesVault, routeVaultSlug, type WebRoute } from '../utils/webRoute'
import { useLastActiveNote } from './useLastActiveNote'
import { usePhoneNoteStack, type PhoneNoteStack } from './usePhoneNoteStack'
import { useSharedNotesReader } from './useSharedNotesView'
import { useWebRouting, type WebRoutingOptions } from './useWebRouting'

export interface ActiveNoteLocationOptions extends Omit<WebRoutingOptions, 'enabled' | 'initialRoute' | 'noteListPane' | 'ready'> {
  /** Restores the last open note: the main window only. */
  enabled: boolean
  isVaultLoading: boolean
}

/** Only the web build routes; desktop, including its browser dev build, keeps its URL. */
function isWebBuild(): boolean {
  return import.meta.env.VITE_TOLARIA_WEB_BUILD === 'true'
}

interface ActiveNoteLocation {
  /** Whether the note to start with is open, or it is known that there is none. */
  ready: boolean
  stack: PhoneNoteStack
}

type RouteEntryResolver = (entries: VaultEntry[]) => VaultEntry | null | undefined

function useInitialWebRoute(enabled: boolean): WebRoute | null {
  const [route] = useState(() => (enabled ? parseWebRoute(window.location.search) : null))
  return route
}

/**
 * A shared note that is gone is said to be gone: no other note may pass for it (TOL-637). A public
 * link leads to one note only, so there the path in the address doesn't matter (TOL-658).
 */
function useRouteEntryResolver(
  route: WebRoute | null,
  { vaultPath, vaults }: Pick<ActiveNoteLocationOptions, 'vaultPath' | 'vaults'>,
): RouteEntryResolver | undefined {
  const resolve = useCallback<RouteEntryResolver>((entries) => {
    if (!route?.note || !routeMatchesVault(route, routeVaultSlug({ vaultPath, vaults }))) return undefined
    return findRouteEntry(entries, { notePath: route.note, vaultPath }) ?? (getSharedNotesReader() === 'guest' ? null : undefined)
  }, [route, vaultPath, vaults])
  return route?.note ? resolve : undefined
}

/** Single shared notes have no home to start from: the first one opens (TOL-637). */
function firstSharedNote(entries: VaultEntry[]): VaultEntry | undefined {
  return getSharedNotesReader() ? entries.at(0) : undefined
}

/**
 * Which note is open when the app starts, and on the web where the URL says it is: the note a
 * shared or reloaded URL names wins over the last open note, then the URL follows (TOL-175).
 * At phone width the web build shows the list or the note, and the URL says which (TOL-193).
 */
export function useActiveNoteLocation({ enabled, isVaultLoading, ...routing }: ActiveNoteLocationOptions): ActiveNoteLocation {
  const webRouting = enabled && isWebBuild()
  const sharedNotesOnly = useSharedNotesReader() !== null
  const initialRoute = useInitialWebRoute(webRouting)
  const preferredEntry = useRouteEntryResolver(initialRoute, routing)
  const ready = useLastActiveNote({
    activeTabPath: routing.activeNotePath,
    enabled,
    entries: routing.entries,
    isVaultLoading,
    openNote: routing.openNote,
    preferredEntry,
    fallbackEntry: firstSharedNote,
  })
  const { noteListPane, stack } = usePhoneNoteStack({
    activeNotePath: routing.activeNotePath,
    enabled: webRouting,
    initialRoute,
    ready,
  })
  // The address keeps naming a shared note that is gone, so that loading the page again asks for it again.
  const nothingToName = sharedNotesOnly && routing.activeNotePath === null
  useWebRouting({ ...routing, enabled: webRouting, initialRoute, noteListPane, ready: ready && !nothingToName })
  return { ready, stack }
}

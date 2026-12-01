import { invoke } from '@tauri-apps/api/core'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useCallback, useRef, useState } from 'react'
import { useInitialPulseLoad } from '../hooks/useInitialPulseLoad'
import type { AppLocale } from '../lib/i18n'
import { isTauri, mockInvoke } from '../mock-tauri'
import type { PulseCommit } from '../types'

const tauriCall = isTauri() ? invoke : mockInvoke
const PAGE_SIZE = 20

interface PulseStateOptions {
  vaultPath: string
  locale: AppLocale
  refreshKey: number
}

interface PulseState {
  commits: PulseCommit[]
  loading: boolean
  loadingMore: boolean
  setLoadingMore: Dispatch<SetStateAction<boolean>>
  error: string | null
  hasMore: boolean
  setHasMore: Dispatch<SetStateAction<boolean>>
  skip: number
  setSkip: Dispatch<SetStateAction<number>>
  setCommits: Dispatch<SetStateAction<PulseCommit[]>>
  sentinelRef: RefObject<HTMLDivElement | null>
  retryLoad: () => void
}

export function usePulseState({ vaultPath, locale, refreshKey }: PulseStateOptions): PulseState {
  const [commits, setCommits] = useState<PulseCommit[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const [skip, setSkip] = useState(0)
  const [retryCount, setRetryCount] = useState(0)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const retryLoad = useCallback(() => setRetryCount((count) => count + 1), [])
  const loadInitialCommits = useCallback(
    () => tauriCall<PulseCommit[]>('get_vault_pulse', { vaultPath, limit: PAGE_SIZE, skip: 0 }),
    [vaultPath],
  )

  useInitialPulseLoad({
    loadCommits: loadInitialCommits,
    locale,
    pageSize: PAGE_SIZE,
    refreshKey,
    retryCount,
    setCommits,
    setError,
    setHasMore,
    setLoading,
    setSkip,
  })

  return {
    commits,
    loading,
    loadingMore,
    setLoadingMore,
    error,
    hasMore,
    setHasMore,
    skip,
    setSkip,
    setCommits,
    sentinelRef,
    retryLoad,
  }
}

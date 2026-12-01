import { invoke } from '@tauri-apps/api/core'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useCallback, useEffect } from 'react'
import { isTauri, mockInvoke } from '../mock-tauri'
import type { PulseCommit } from '../types'

const tauriCall = isTauri() ? invoke : mockInvoke
const PAGE_SIZE = 20

interface PulsePaginationOptions {
  vaultPath: string
  skip: number
  loadingMore: boolean
  hasMore: boolean
  setCommits: Dispatch<SetStateAction<PulseCommit[]>>
  setHasMore: Dispatch<SetStateAction<boolean>>
  setLoadingMore: Dispatch<SetStateAction<boolean>>
  setSkip: Dispatch<SetStateAction<number>>
  sentinelRef: RefObject<HTMLDivElement | null>
}

export function usePulsePagination({
  vaultPath,
  skip,
  loadingMore,
  hasMore,
  setCommits,
  setHasMore,
  setLoadingMore,
  setSkip,
  sentinelRef,
}: PulsePaginationOptions): void {
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const result = await tauriCall<PulseCommit[]>('get_vault_pulse', {
        vaultPath,
        limit: PAGE_SIZE,
        skip,
      })
      setCommits((prev) => [...prev, ...result])
      setHasMore(result.length >= PAGE_SIZE)
      setSkip((previous) => previous + result.length)
    } catch {
      // Silently fail pagination; the user can scroll up and retry.
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, loadingMore, setCommits, setHasMore, setLoadingMore, setSkip, skip, vaultPath])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore()
      },
      { threshold: 0.1 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMore, sentinelRef])
}

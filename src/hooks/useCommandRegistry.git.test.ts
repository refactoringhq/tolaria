import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useCommandRegistry } from './useCommandRegistry'
import { findCommand, makeConfig } from './useCommandRegistry.testUtils'

describe('Git commands', () => {
  it('includes resolve-conflicts command in Git group', () => {
    const config = makeConfig()
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'resolve-conflicts')
    expect(cmd).toBeDefined()
    expect(cmd?.group).toBe('Git')
    expect(cmd?.label).toBe('Resolve Conflicts')
  })

  it('resolve-conflicts is always enabled', () => {
    const config = makeConfig()
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'resolve-conflicts')
    expect(cmd?.enabled).toBe(true)
  })

  it('resolve-conflicts executes onResolveConflicts callback', () => {
    const onResolveConflicts = vi.fn()
    const config = makeConfig({ onResolveConflicts })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'resolve-conflicts')
    cmd?.execute()
    expect(onResolveConflicts).toHaveBeenCalled()
  })

  it('resolve-conflicts has searchable keywords', () => {
    const config = makeConfig()
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'resolve-conflicts')
    expect(cmd?.keywords).toContain('conflict')
    expect(cmd?.keywords).toContain('merge')
  })

  it('commit-push is enabled when modifiedCount > 0', () => {
    const config = makeConfig({ modifiedCount: 5 })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'commit-push')
    expect(cmd?.enabled).toBe(true)
  })

  it('commit-push is disabled when modifiedCount is 0', () => {
    const config = makeConfig({ modifiedCount: 0 })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'commit-push')
    expect(cmd?.enabled).toBe(false)
  })

  it('includes initialize-git command for non-git vaults', () => {
    const onInitializeGit = vi.fn()
    const config = makeConfig({ isGitVault: false, onInitializeGit })
    const { result } = renderHook(() => useCommandRegistry(config))
    const cmd = findCommand(result.current, 'initialize-git')

    expect(cmd).toBeDefined()
    expect(cmd?.group).toBe('Git')
    expect(cmd?.label).toBe('Initialize Git for Current Vault')
    expect(cmd?.enabled).toBe(true)

    cmd?.execute()
    expect(onInitializeGit).toHaveBeenCalledOnce()
  })

  it('hides remote git commands for non-git vaults', () => {
    const config = makeConfig({ isGitVault: false, modifiedCount: 5 })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'commit-push')).toBeUndefined()
    expect(findCommand(result.current, 'git-pull')).toBeUndefined()
    expect(findCommand(result.current, 'add-remote')).toBeUndefined()
    expect(findCommand(result.current, 'view-changes')).toBeUndefined()
  })

  it('hides all Git commands when Git features are disabled globally', () => {
    const config = makeConfig({ gitFeaturesEnabled: false, isGitVault: false, modifiedCount: 5 })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'initialize-git')).toBeUndefined()
    expect(findCommand(result.current, 'commit-push')).toBeUndefined()
    expect(findCommand(result.current, 'git-pull')).toBeUndefined()
    expect(findCommand(result.current, 'add-remote')).toBeUndefined()
    expect(findCommand(result.current, 'view-changes')).toBeUndefined()
  })

  it('exposes a single pull command for all active repositories', () => {
    const onPull = vi.fn()
    const onPullRepository = vi.fn()
    const config = makeConfig({
      gitRepositories: [
        { path: '/vault/main', label: 'Main Vault', defaultForNewNotes: true },
        { path: '/vault/brian', label: 'Brian', defaultForNewNotes: false },
      ],
      onPull,
      onPullRepository,
    })
    const { result } = renderHook(() => useCommandRegistry(config))

    expect(findCommand(result.current, 'git-pull-0')).toBeUndefined()
    expect(findCommand(result.current, 'git-pull-1')).toBeUndefined()

    const pull = findCommand(result.current, 'git-pull')
    expect(pull?.label).toBe('Pull from Remote')
    pull?.execute()
    expect(onPull).toHaveBeenCalled()
    expect(onPullRepository).not.toHaveBeenCalled()
  })

  it('resolve-conflicts stays enabled across rerenders', () => {
    const config = makeConfig()
    const { result, rerender } = renderHook(
      (props) => useCommandRegistry(props),
      { initialProps: config },
    )
    expect(findCommand(result.current, 'resolve-conflicts')?.enabled).toBe(true)

    rerender(makeConfig())
    expect(findCommand(result.current, 'resolve-conflicts')?.enabled).toBe(true)
  })
})

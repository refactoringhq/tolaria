import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { reportExternalOpenFailure } from '../utils/externalOpenFailure'
import { useExternalOpenFailureToast } from './useExternalOpenFailureToast'

describe('useExternalOpenFailureToast', () => {
  it('tells the user the link was copied when the opener fails', () => {
    const onToast = vi.fn()
    renderHook(() => useExternalOpenFailureToast('en', onToast))

    reportExternalOpenFailure({ target: 'link', copied: true })

    expect(onToast).toHaveBeenCalledWith("Couldn't open the link, so it was copied to the clipboard")
  })

  it('explains link and file failures that leave nothing on the clipboard', () => {
    const onToast = vi.fn()
    renderHook(() => useExternalOpenFailureToast('en', onToast))

    reportExternalOpenFailure({ target: 'link', copied: false })
    reportExternalOpenFailure({ target: 'file', copied: false })

    expect(onToast.mock.calls).toEqual([
      ["Couldn't open the link. Check that a default browser is set up"],
      ["Couldn't open the file. Check that an app is set up to open it"],
    ])
  })

  it('stops showing messages once the window unmounts', () => {
    const onToast = vi.fn()
    const { unmount } = renderHook(() => useExternalOpenFailureToast('en', onToast))

    unmount()
    reportExternalOpenFailure({ target: 'link', copied: true })

    expect(onToast).not.toHaveBeenCalled()
  })
})

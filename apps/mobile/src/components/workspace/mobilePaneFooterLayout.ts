import { Platform, type ViewStyle } from 'react-native'

export const mobilePaneFooterRowHeight = 48

/**
 * iOS centers the row across `48 + bottom`, so the thin home indicator sits under its lower edge (TOL-115).
 * Android's navigation bar is as tall as the row, so the row box stays exactly one row tall and the bar's
 * inset is reserved below it: nothing can center the controls across the bar (TOL-560, TOL-582).
 */
export function mobilePaneFooterFrame(bottom = 0, platform: string = Platform.OS): ViewStyle {
  const frame: ViewStyle = { paddingBottom: 0, alignItems: 'center', flexShrink: 0 }
  return platform === 'android'
    ? { ...frame, height: mobilePaneFooterRowHeight, marginBottom: bottom }
    : { ...frame, height: mobilePaneFooterRowHeight + bottom }
}

/** A horizontally scrolling footer: the viewport owns the inset and its content stays one row tall. */
export function mobilePaneFooterScroller(bottom = 0, platform: string = Platform.OS) {
  const android = platform === 'android'
  return {
    viewport: android
      ? { height: mobilePaneFooterRowHeight, marginBottom: bottom }
      : { height: mobilePaneFooterRowHeight + bottom },
    content: mobilePaneFooterFrame(android ? 0 : bottom, platform),
  }
}

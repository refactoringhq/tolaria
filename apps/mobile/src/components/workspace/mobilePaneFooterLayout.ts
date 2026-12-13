import { Platform, type ViewStyle } from 'react-native'

export const mobilePaneFooterRowHeight = 48

/**
 * Include the bottom system area in the height, not as an offset above it. iOS centers the row across the
 * thin home indicator; Android's navigation bar is as tall as the row, so the row stays fully above it.
 */
export function mobilePaneFooterFrame(bottom = 0): ViewStyle {
  return {
    height: mobilePaneFooterRowHeight + bottom,
    paddingBottom: Platform.OS === 'android' ? bottom : 0,
    alignItems: 'center',
    flexShrink: 0,
  }
}

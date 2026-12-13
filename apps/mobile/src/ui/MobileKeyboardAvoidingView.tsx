import { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View, type KeyboardEvent, type KeyboardEventName, type LayoutChangeEvent, type ViewProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** Keep nested tablet surfaces in the keyboard's screen-coordinate space. */
export function MobileKeyboardAvoidingView({ children, onLayout, ...props }: ViewProps) {
  const host = useRef<View>(null)
  const [frame, setFrame] = useState({ top: 0, height: 0 })
  const keyboard = useKeyboardFrame()
  const overlap = keyboard?.screenY
    ? Math.min(frame.height, Math.max(0, frame.top + frame.height - keyboard.screenY)) : 0
  const insets = useSafeAreaInsets()
  const measureOrigin = useCallback((event: LayoutChangeEvent) => {
    host.current?.measureInWindow((_x, top, _width, height) => setFrame({ top, height }))
    onLayout?.(event)
  }, [onLayout])

  return (
    <View {...props} ref={host} collapsable={false} onLayout={measureOrigin}>
      <View style={[styles.content, { paddingBottom: overlap }]}>
        <KeyboardAvoidingView
          enabled={Platform.OS !== 'ios'}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={frame.top}
          style={[styles.content, { paddingTop: Math.max(0, insets.top - frame.top) }]}
        >
          {children}
        </KeyboardAvoidingView>
      </View>
    </View>
  )
}

/** Cover both an already visible keyboard and events racing the editor's mount. Edge-to-edge Android
 * windows no longer resize for the keyboard and only report completed keyboard changes. */
function useKeyboardFrame() {
  const [keyboard, setKeyboard] = useState(() => keyboardEvents[Platform.OS] ? Keyboard.metrics() : undefined)
  useEffect(() => {
    const events = keyboardEvents[Platform.OS]
    if (!events) return
    const animate = (event: KeyboardEvent) => { if (Platform.OS === 'ios') Keyboard.scheduleLayoutAnimation(event) }
    const show = (event: KeyboardEvent) => {
      animate(event)
      setKeyboard(event.endCoordinates)
    }
    const hide = (event: KeyboardEvent) => {
      animate(event)
      setKeyboard(undefined)
    }
    const listeners = [...events.show.map(name => Keyboard.addListener(name, show)),
      Keyboard.addListener(events.hide, hide)]
    return () => { for (const listener of listeners) listener.remove() }
  }, [])
  return keyboard
}

const keyboardEvents: Partial<Record<typeof Platform.OS, { show: KeyboardEventName[]; hide: KeyboardEventName }>> = {
  ios: { show: ['keyboardWillChangeFrame', 'keyboardDidShow', 'keyboardWillShow'], hide: 'keyboardWillHide' },
  android: { show: ['keyboardDidShow'], hide: 'keyboardDidHide' },
}

const styles = StyleSheet.create({ content: { flex: 1, minHeight: 0 } })

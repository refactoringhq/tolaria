import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useLatestRef } from '../hooks/useLatestRef'
import type { ToastContent, ToastMessage } from '../lib/toastContent'

/** Long enough to read a sentence and to reach its button. */
const LONG_DURATION_MS = 8000

const TOAST_LOOK = cn(
  "fixed bottom-8 left-1/2 -translate-x-1/2 z-[1100]",
  "bg-secondary text-foreground px-5 py-2 rounded-lg text-[13px]",
  "shadow-[0_4px_16px_var(--shadow-dialog)]",
  "animate-in slide-in-from-bottom-2 fade-in duration-200"
)

interface ToastProps {
  message: ToastContent | null
  onDismiss: () => void
  /** How long a short message stays, in milliseconds. */
  duration?: number
}

function ShortToast({ text, onDismiss, duration }: { text: string; onDismiss: () => void; duration: number }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, duration)
    return () => { clearTimeout(timer); }
  }, [text, onDismiss, duration])

  return <div role="status" data-slot="toast" className={TOAST_LOOK}>{text}</div>
}

/** A sentence, mostly with a button. It doesn't leave while the pointer or the keyboard is on it. */
function LongToast({ message, onDismiss }: { message: ToastMessage; onDismiss: () => void }) {
  const { text, action } = message
  const [held, setHeld] = useState(false)
  const dismiss = useLatestRef(onDismiss)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(() => dismiss.current(), LONG_DURATION_MS)
    return () => { clearTimeout(timer); }
  }, [message, held, dismiss])

  return (
    <div
      role="status"
      data-slot="toast"
      className={cn(TOAST_LOOK, "flex w-max max-w-[min(36rem,calc(100%-2rem))] items-center gap-3")}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="min-w-0 break-words">{text}</span>
      {action && (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="h-auto shrink-0 p-0 text-[13px]"
          onClick={() => {
            onDismiss()
            action.run()
          }}
        >
          {action.label}
        </Button>
      )}
    </div>
  )
}

export function Toast({ message, onDismiss, duration = 2000 }: ToastProps) {
  if (!message) return null
  if (typeof message === 'string') return <ShortToast text={message} onDismiss={onDismiss} duration={duration} />
  return <LongToast message={message} onDismiss={onDismiss} />
}

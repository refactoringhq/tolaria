import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AiPanelMessageHistory } from './AiPanelChrome'
import type { AiAgentMessage } from '../hooks/useCliAiAgent'

vi.mock('./AiMessage', () => ({
  AiMessage: (props: { response?: string }) => (
    <div data-testid="ai-message">
      {props.response}
      <button type="button">Copy</button>
    </div>
  ),
}))

const CLIENT_HEIGHT = 300

interface FakeViewport {
  element: HTMLElement
  setContentHeight: (height: number) => void
  userScrollTo: (top: number) => void
}

function fakeViewport(element: HTMLElement): FakeViewport {
  let contentHeight = CLIENT_HEIGHT
  let top = 0
  const clamp = (value: number) => Math.max(0, Math.min(value, contentHeight - CLIENT_HEIGHT))
  Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => CLIENT_HEIGHT })
  Object.defineProperty(element, 'scrollHeight', { configurable: true, get: () => contentHeight })
  Object.defineProperty(element, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => { top = clamp(value) },
  })
  return {
    element,
    setContentHeight: (height) => {
      contentHeight = height
      top = clamp(top)
    },
    userScrollTo: (value) => {
      top = clamp(value)
      fireEvent.scroll(element)
    },
  }
}

function streamingMessages(response: string, isStreaming = true): AiAgentMessage[] {
  return [{ userMessage: 'Explain the note', actions: [], response, isStreaming, id: 'msg-1' }]
}

function renderHistory() {
  vi.stubGlobal('requestAnimationFrame', undefined)
  const props = {
    agentLabel: 'Claude Code',
    agentReadiness: 'ready' as const,
    isActive: true,
    hasContext: true,
  }
  const view = render(<AiPanelMessageHistory {...props} messages={streamingMessages('Hello')} />)
  const viewport = fakeViewport(screen.getByTestId('ai-message').parentElement as HTMLElement)
  const stream = (height: number, response: string, isStreaming = true) => {
    viewport.setContentHeight(height)
    view.rerender(<AiPanelMessageHistory {...props} messages={streamingMessages(response, isStreaming)} />)
  }
  return { viewport, stream }
}

describe('AiPanelMessageHistory scroll position (TOL-619)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('follows streamed text while the reader stays at the end', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    expect(viewport.element.scrollTop).toBe(700)
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(1_100)
  })

  it('keeps a small upward scroll while the response is still streaming', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    viewport.userScrollTo(690)
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(690)
  })

  it('stops following as soon as the wheel moves up, before the scroll event lands', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    fireEvent.wheel(viewport.element, { deltaY: -40 })
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(700)
  })

  it('stops following when the reader pages up from a focused control in the transcript', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    const copyButton = screen.getByRole('button', { name: 'Copy' })
    copyButton.focus()
    fireEvent.keyDown(copyButton, { key: 'PageUp' })
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(700)
  })

  it('keeps the reader position when the response finishes', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    viewport.userScrollTo(400)
    stream(1_400, 'Hello world, the full answer', false)
    expect(viewport.element.scrollTop).toBe(400)
  })

  it('follows again once the reader scrolls back to the end', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    viewport.userScrollTo(400)
    viewport.userScrollTo(690)
    viewport.userScrollTo(700)
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(1_100)
  })

  it('resumes following when the reader scrolls down close to the end', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    viewport.userScrollTo(400)
    viewport.userScrollTo(690)
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(1_100)
  })

  it('keeps following when the wheel moves up on a transcript that does not scroll yet', () => {
    const { viewport, stream } = renderHistory()
    fireEvent.wheel(viewport.element, { deltaY: -40 })
    stream(1_000, 'Hello world, a longer answer')
    expect(viewport.element.scrollTop).toBe(700)
  })

  it('ignores downward wheel and unrelated keys', () => {
    const { viewport, stream } = renderHistory()
    stream(1_000, 'Hello world')
    fireEvent.wheel(viewport.element, { deltaY: 40 })
    fireEvent.keyDown(viewport.element, { key: 'ArrowDown' })
    stream(1_400, 'Hello world, more text')
    expect(viewport.element.scrollTop).toBe(1_100)
  })
})

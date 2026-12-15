import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTranslator } from '../lib/i18n'
import { resetAccountAiForTests } from '../lib/accountAi/accountAiStore'
import { AccountAiModelSettings } from './AccountAiModelSettings'
import { AiAgentSettingsSection } from './AiAgentSettingsSection'

type RemoteWindow = { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const trackEvent = vi.fn()
vi.mock('../lib/telemetry', () => ({ trackEvent: (...args: unknown[]) => trackEvent(...args) }))

const t = createTranslator('en')
const SAVED = { provider: 'anthropic', modelId: 'claude-sonnet-4-5', keyHint: '0001' }

function routeModel(answers: Response[]) {
  const fetch = vi.fn(async () => (answers.shift() ?? Response.json({ model: null })).clone())
  vi.stubGlobal('fetch', fetch)
  return fetch
}

beforeEach(() => {
  resetAccountAiForTests()
  Object.assign(window as RemoteWindow, { TOLARIA_REMOTE_URL: 'https://front.test', TOLARIA_REMOTE_TOKEN: 'via-front' })
  trackEvent.mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete (window as RemoteWindow).TOLARIA_REMOTE_URL
  delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN
  resetAccountAiForTests()
})

describe('the web AI model settings', () => {
  it('saves a key on the account, clears the field and shows only its last characters', async () => {
    const fetch = routeModel([Response.json({ model: null }), Response.json({ model: SAVED })])
    render(<AccountAiModelSettings t={t} />)
    await screen.findByText(/No model key saved yet/)

    fireEvent.change(screen.getByTestId('account-ai-key'), { target: { value: ' sk-test-0001 ' } })
    fireEvent.click(screen.getByTestId('account-ai-save'))

    await screen.findByText('Anthropic · claude-sonnet-4-5 · key ending in 0001')
    expect(screen.getByTestId('account-ai-key')).toHaveValue('')
    expect(screen.getByTestId('account-ai-feedback')).toHaveTextContent('Key saved on your account.')
    expect(fetch).toHaveBeenLastCalledWith('/api/ai/model', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ provider: 'anthropic', modelId: 'claude-3-5-sonnet-latest', apiKey: 'sk-test-0001' }),
    }))
    expect(trackEvent).toHaveBeenCalledWith('account_ai_key_saved', { provider: 'anthropic' })
  })

  it('shows the saved provider and model once they load, and reads them again when opened', async () => {
    const fetch = routeModel([Response.json({ model: { provider: 'open_ai', modelId: 'gpt-4.1', keyHint: 'zzzz' } })])
    render(<AccountAiModelSettings t={t} />)

    await screen.findByText('OpenAI · gpt-4.1 · key ending in zzzz')
    expect(screen.getByDisplayValue('gpt-4.1')).toBeInTheDocument()
    expect(screen.getByTestId('account-ai-provider')).toHaveTextContent('OpenAI')
    expect(fetch).toHaveBeenCalledWith('/api/ai/model', expect.objectContaining({ method: 'GET' }))
  })

  it('keeps what the user typed when the account model arrives late', async () => {
    let answer: (response: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve })))
    render(<AccountAiModelSettings t={t} />)

    fireEvent.change(screen.getByPlaceholderText('claude-3-5-sonnet-latest'), { target: { value: 'my-model' } })
    await act(async () => answer(Response.json({ model: { provider: 'open_ai', modelId: 'gpt-4.1', keyHint: 'zzzz' } })))

    await screen.findByText('OpenAI · gpt-4.1 · key ending in zzzz')
    expect(screen.getByDisplayValue('my-model')).toBeInTheDocument()
    expect(screen.getByTestId('account-ai-provider')).toHaveTextContent('Anthropic')
  })

  it('shows why a save failed', async () => {
    routeModel([Response.json({ model: null }), Response.json({ error: { code: 'invalid_request' } }, { status: 400 })])
    render(<AccountAiModelSettings t={t} />)
    await screen.findByText(/No model key saved yet/)

    fireEvent.change(screen.getByTestId('account-ai-key'), { target: { value: 'bad' } })
    fireEvent.click(screen.getByTestId('account-ai-save'))

    expect(await screen.findByTestId('account-ai-feedback')).toHaveTextContent('Check the provider, model and key, then save again.')
  })

  it('removes a saved key', async () => {
    routeModel([Response.json({ model: SAVED }), new Response(null, { status: 204 })])
    render(<AccountAiModelSettings t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))

    await screen.findByText(/No model key saved yet/)
    expect(trackEvent).toHaveBeenCalledWith('account_ai_key_removed')
  })

  it('says when the server has no AI chat, and offers no save', async () => {
    routeModel([new Response('', { status: 404 })])
    render(<AccountAiModelSettings t={t} />)

    await screen.findByText("AI chat isn't available on this server.")
    fireEvent.change(screen.getByTestId('account-ai-key'), { target: { value: 'sk' } })
    expect(screen.getByTestId('account-ai-save')).toBeDisabled()
  })

  it('takes the place of the agents and desktop model setup on the web', async () => {
    routeModel([Response.json({ model: null })])
    render(
      <AiAgentSettingsSection
        t={t}
        aiFeaturesEnabled
        setAiFeaturesEnabled={vi.fn()}
        aiAgentsStatus={{} as never}
        defaultAiAgent="claude_code"
        setDefaultAiAgent={vi.fn()}
        defaultAiTarget="agent:claude_code"
        setDefaultAiTarget={vi.fn()}
        aiModelProviders={[]}
        setAiModelProviders={vi.fn()}
        onCopyMcpConfig={vi.fn()}
      />,
    )

    await act(async () => {})
    expect(screen.getByTestId('account-ai-settings')).toBeInTheDocument()
    expect(screen.queryByTestId('settings-default-ai-agent')).toBeNull()
    expect(screen.queryByTestId('settings-copy-mcp-config')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByTestId('settings-mcp-allowed-roots')).toBeNull()
  })
})

describe('the desktop AI settings', () => {
  it('keep the agent and model setup', async () => {
    delete (window as RemoteWindow).TOLARIA_REMOTE_URL
    resetAccountAiForTests()
    render(
      <AiAgentSettingsSection
        t={t}
        aiFeaturesEnabled
        setAiFeaturesEnabled={vi.fn()}
        aiAgentsStatus={{} as never}
        defaultAiAgent="claude_code"
        setDefaultAiAgent={vi.fn()}
        defaultAiTarget="agent:claude_code"
        setDefaultAiTarget={vi.fn()}
        aiModelProviders={[]}
        setAiModelProviders={vi.fn()}
        mcpAllowedRoots={[]}
        setMcpAllowedRoots={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByTestId('settings-default-ai-agent')).toBeInTheDocument())
    expect(screen.queryByTestId('account-ai-settings')).toBeNull()
    expect(screen.getByTestId('settings-mcp-allowed-roots')).toBeInTheDocument()
  })
})

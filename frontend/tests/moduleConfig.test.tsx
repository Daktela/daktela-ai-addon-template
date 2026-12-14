import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { GreetingPickerConfig } from '../src/moduleConfig/GreetingPickerConfig'
import { type ModuleConfigInit, onInit, resetHostBridge } from '../src/moduleConfig/hostBridge'

type Call = { type: 'call'; id: number; fn: string; args: Record<string, unknown> }
type Answer = (call: Call) => { result: unknown } | { error: string }

const SUGGESTIONS = [{ text: 'Hello, how can I help you?' }, { text: 'Welcome to Demo shop.' }]

const defaultAnswer: Answer = (call) => {
  if (call.fn === 'addonRequest') return { result: { status: 200, data: SUGGESTIONS } }
  return { result: { ok: true } }
}

beforeAll(() => {
  // jsdom has no ResizeObserver; the bridge uses it to report the height.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

/**
 * Plays the dialog builder: sends `init` with a MessagePort, records the calls
 * of the window and answers them, the way ModuleConfigFrame.tsx does.
 */
function connectBuilder(answer: Answer = defaultAnswer, init: Partial<ModuleConfigInit> = {}) {
  const calls: Call[] = []
  const channel = new MessageChannel()
  channel.port1.onmessage = (event: MessageEvent<Call>) => {
    calls.push(event.data)
    const reply = answer(event.data)
    channel.port1.postMessage(
      'error' in reply
        ? { type: 'error', id: event.data.id, code: reply.error }
        : { type: 'result', id: event.data.id, result: reply.result },
    )
  }
  const renders: ModuleConfigInit[] = []
  stopListening.push(onInit((received) => renders.push(received)))
  window.dispatchEvent(
    new MessageEvent('message', {
      source: window.parent,
      ports: [channel.port2],
      data: {
        type: 'init',
        protocolVersion: 1,
        moduleName: 'greeting_picker',
        attributes: { greeting: 'Hello!' },
        locale: 'en',
        readOnly: false,
        ...init,
      },
    }),
  )
  return { calls, renders, builder: channel.port1 }
}

const stopListening: (() => void)[] = []

afterEach(() => {
  stopListening.splice(0).forEach((stop) => stop())
  resetHostBridge()
})

describe('the host bridge', () => {
  it('renders the window with the init data of the builder', () => {
    const { renders } = connectBuilder()

    expect(renders).toEqual([
      {
        protocolVersion: 1,
        moduleName: 'greeting_picker',
        attributes: { greeting: 'Hello!' },
        locale: 'en',
        readOnly: false,
      },
    ])
  })

  it('ignores a message that is not a valid init', () => {
    const render = vi.fn()
    stopListening.push(onInit(render))
    window.dispatchEvent(
      new MessageEvent('message', { source: window.parent, data: { type: 'init', protocolVersion: 2 } }),
    )

    expect(render).not.toHaveBeenCalled()
  })

  it('renders again when the builder changes the locale', async () => {
    const { renders, builder } = connectBuilder()

    builder.postMessage({ type: 'locale', locale: 'cs' })

    await waitFor(() => expect(renders.at(-1)?.locale).toBe('cs'))
  })
})

describe('the greeting_picker configuration window', () => {
  const mount = (answer?: Answer, init: Partial<ModuleConfigInit> = {}) => {
    const connection = connectBuilder(answer, init)
    const props = connection.renders[0]
    render(<GreetingPickerConfig init={props} />)
    return connection
  }

  it('loads the suggestions of the locale from the addon', async () => {
    const { calls } = mount(undefined, { locale: 'cs-CZ' })

    expect(await screen.findByText('Welcome to Demo shop.')).toBeInTheDocument()
    expect(calls[0]).toMatchObject({
      type: 'call',
      fn: 'addonRequest',
      args: { method: 'GET', path: '/api/module-config/greeting_picker/suggestions/cs' },
    })
    expect(screen.getByLabelText('Pozdrav')).toHaveValue('Hello!')
  })

  it('saves a picked suggestion as the greeting attribute', async () => {
    const { calls } = mount()

    await userEvent.click(await screen.findByText('Welcome to Demo shop.'))

    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        fn: 'save',
        args: { attributes: { greeting: 'Welcome to Demo shop.' } },
      }),
    )
    expect(screen.getByLabelText('Greeting')).toHaveValue('Welcome to Demo shop.')
  })

  it('saves a typed greeting when the field loses focus', async () => {
    const { calls } = mount()

    const field = screen.getByLabelText('Greeting')
    await userEvent.clear(field)
    await userEvent.type(field, 'Good morning')
    await userEvent.tab()

    await waitFor(() =>
      expect(calls.filter((call) => call.fn === 'save').at(-1)?.args).toEqual({
        attributes: { greeting: 'Good morning' },
      }),
    )
  })

  it('tells the designer when the builder refuses the value', async () => {
    mount((call) => (call.fn === 'save' ? { result: { ok: false } } : defaultAnswer(call)))

    await userEvent.click(await screen.findByText('Welcome to Demo shop.'))

    expect(await screen.findByRole('alert')).toHaveTextContent('The greeting could not be saved.')
  })

  it('tells the designer when the addon fails', async () => {
    mount((call) =>
      call.fn === 'addonRequest' ? { result: { status: 502, data: null } } : defaultAnswer(call),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('The suggestions could not be loaded.')
  })

  it('tells the designer when the builder call fails', async () => {
    mount((call) => (call.fn === 'addonRequest' ? { error: 'call_failed' } : defaultAnswer(call)))

    expect(await screen.findByRole('alert')).toHaveTextContent('The suggestions could not be loaded.')
  })
})

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../dist/module-config')

describe.skipIf(!existsSync(resolve(DIST, 'index.html')))('the built configuration window', () => {
  it('references its assets relative to index.html', () => {
    // The builder serves the page from /api/addon-module-config/:id/:version/, so an
    // absolute /assets/ path would load from the platform root and 404.
    const html = readFileSync(resolve(DIST, 'index.html'), 'utf8')

    expect(html).toMatch(/src="\.\/assets\//)
    expect(html).not.toMatch(/(src|href)="\/assets\//)
  })
})

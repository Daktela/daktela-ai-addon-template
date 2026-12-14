import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GreetingPickerConfig } from '../src/moduleConfig/GreetingPickerConfig'
import type { ModuleConfigInit } from '../src/moduleConfig/hostBridge'
import * as hostBridge from '../src/moduleConfig/hostBridge'

const init = (overrides: Partial<ModuleConfigInit> = {}): ModuleConfigInit => ({
  protocolVersion: 1,
  moduleName: 'greeting_picker',
  attributes: { greeting: 'Hello!' },
  locale: 'en',
  readOnly: false,
  ...overrides,
})

const SUGGESTIONS = [{ text: 'Hello, how can I help you?' }, { text: 'Welcome to Demo shop.' }]

describe('the greeting_picker configuration window', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('loads the suggestions of the locale from the addon', async () => {
    const request = vi.spyOn(hostBridge, 'requestAddon').mockResolvedValue({ status: 200, data: SUGGESTIONS })

    render(<GreetingPickerConfig init={init({ locale: 'cs-CZ' })} />)

    expect(await screen.findByText('Welcome to Demo shop.')).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('/api/module-config/greeting_picker/suggestions/cs')
    expect(screen.getByLabelText('Pozdrav')).toHaveValue('Hello!')
  })

  it('saves a picked suggestion as the greeting attribute', async () => {
    vi.spyOn(hostBridge, 'requestAddon').mockResolvedValue({ status: 200, data: SUGGESTIONS })
    const save = vi.spyOn(hostBridge, 'saveAttributes').mockResolvedValue({ ok: true })

    render(<GreetingPickerConfig init={init()} />)
    await userEvent.click(await screen.findByText('Welcome to Demo shop.'))

    expect(save).toHaveBeenCalledWith({ greeting: 'Welcome to Demo shop.' })
    expect(screen.getByLabelText('Greeting')).toHaveValue('Welcome to Demo shop.')
  })

  it('saves a typed greeting when the field loses focus', async () => {
    vi.spyOn(hostBridge, 'requestAddon').mockResolvedValue({ status: 200, data: [] })
    const save = vi.spyOn(hostBridge, 'saveAttributes').mockResolvedValue({ ok: true })

    render(<GreetingPickerConfig init={init()} />)
    const field = screen.getByLabelText('Greeting')
    await userEvent.clear(field)
    await userEvent.type(field, 'Good morning')
    await userEvent.tab()

    expect(save).toHaveBeenLastCalledWith({ greeting: 'Good morning' })
  })

  it('tells the designer when the builder refuses the value', async () => {
    vi.spyOn(hostBridge, 'requestAddon').mockResolvedValue({ status: 200, data: SUGGESTIONS })
    vi.spyOn(hostBridge, 'saveAttributes').mockResolvedValue({ ok: false })

    render(<GreetingPickerConfig init={init()} />)
    await userEvent.click(await screen.findByText('Welcome to Demo shop.'))

    expect(await screen.findByRole('alert')).toHaveTextContent('The greeting could not be saved.')
  })

  it('tells the designer when the addon fails', async () => {
    vi.spyOn(hostBridge, 'requestAddon').mockResolvedValue({ status: 502, data: [] })

    render(<GreetingPickerConfig init={init()} />)

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('The suggestions could not be loaded.'),
    )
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

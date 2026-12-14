import {
  type WidgetMountProps,
  WidgetRequestError,
  type WidgetRequestFunction,
} from '@coworkers/cw-addons-widget-sdk'
import { createMountWidget } from '@coworkers/cw-addons-widget-sdk/react'
import { createWidgetCloseResult, createWidgetMountProps } from '@coworkers/cw-addons-widget-sdk/testing'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Order } from '../src/widgets/order'
import { widgetRegistry } from '../src/widgets/registry'

const ORDER: Order = {
  order_id: 'order-12345',
  status: 'in_transit',
  currency: 'CZK',
  items: [
    { name: 'Trail running shoes', quantity: 1, unit_price: 2490 },
    { name: 'Merino socks', quantity: 2, unit_price: 290 },
  ],
  delivery: { id: 'a', day: '2026-12-16', window: '08:00-12:00' },
  delivery_options: [
    { id: 'b', day: '2026-12-16', window: '16:00-20:00' },
    { id: 'c', day: '2026-12-17', window: '08:00-12:00' },
  ],
}

const mountWidget = createMountWidget(widgetRegistry)
let unmount: (() => void) | undefined

const mount = (request: WidgetRequestFunction, overrides: Partial<WidgetMountProps> = {}) => {
  const close = vi.fn().mockResolvedValue(createWidgetCloseResult({ closed: true, delivered: true }))
  const element = document.createElement('div')
  document.body.append(element)
  act(() => {
    const handle = mountWidget(
      element,
      createWidgetMountProps({
        integrationName: 'show_order',
        attributes: { order_id: 'order-12345' },
        locale: 'en',
        request,
        close,
        ...overrides,
      }),
    )
    unmount = () => handle.unmount()
  })
  return { close }
}

const respondWith = (order: Order): WidgetRequestFunction =>
  vi.fn(async (request) => {
    if (request.method === 'POST') {
      const slot = order.delivery_options.find(
        (option) => option.id === (request.body as { slot_id: string }).slot_id,
      )
      return { status: 200, data: { ...order, delivery: slot } as never }
    }
    return { status: 200, data: order as never }
  })

afterEach(() => {
  act(() => unmount?.())
  document.body.innerHTML = ''
})

describe('the show_order widget', () => {
  it('loads the order through the host request bridge', async () => {
    const request = respondWith(ORDER)
    mount(request)

    expect(await screen.findByText('Order order-12345')).toBeInTheDocument()
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('On the way')
    expect(screen.getByText('Merino socks')).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', path: '/api/widget/orders/order-12345' }),
    )
  })

  it('moves the delivery, then closes with the change for the agent', async () => {
    const request = respondWith(ORDER)
    const { close } = mount(request)

    await userEvent.click(await screen.findByRole('button', { name: 'Change' }))
    await userEvent.click(screen.getByRole('radio', { name: /Thu, Dec 17/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Move delivery' }))

    await waitFor(() =>
      expect(close).toHaveBeenCalledWith({
        action: 'delivery_moved',
        order_id: 'order-12345',
        from: '2026-12-16 08:00-12:00',
        to: '2026-12-17 08:00-12:00',
      }),
    )
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: '/api/widget/orders/order-12345/delivery',
        body: { slot_id: 'c' },
      }),
    )
  })

  it('hands the conversation back to the agent', async () => {
    const { close } = mount(respondWith(ORDER))

    await userEvent.click(await screen.findByRole('button', { name: 'Ask about this order' }))

    expect(close).toHaveBeenCalledWith({ action: 'ask_about_order', order_id: 'order-12345' })
  })

  it('shows no actions in the chat history', async () => {
    mount(respondWith(ORDER), { readOnly: true })

    expect(await screen.findByText('Order order-12345')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('tells the customer when the order does not exist', async () => {
    mount(vi.fn().mockRejectedValue(new WidgetRequestError('Not found', 'http_error', 404)))

    expect(await screen.findByRole('alert')).toHaveTextContent('This order was not found.')
  })

  it('treats an error status in the response as an error', async () => {
    mount(vi.fn().mockResolvedValue({ status: 404, data: { detail: 'Order not found' } }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This order was not found.')
  })

  it('shows the error when the addon refuses the new delivery time', async () => {
    const request = vi.fn(async (call: { method: string }) =>
      call.method === 'POST'
        ? { status: 409, data: { detail: 'Slot is not offered' } }
        : { status: 200, data: ORDER },
    ) as unknown as WidgetRequestFunction
    const { close } = mount(request)

    await userEvent.click(await screen.findByRole('button', { name: 'Change' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move delivery' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The delivery could not be moved.')
    expect(close).not.toHaveBeenCalled()
  })

  it('offers to send the result again when the chat does not take it', async () => {
    const element = document.createElement('div')
    document.body.append(element)
    const close = vi
      .fn()
      .mockRejectedValueOnce(new WidgetRequestError('Gone', 'transport_error'))
      .mockResolvedValue(createWidgetCloseResult({ closed: true, delivered: true }))
    act(() => {
      const handle = mountWidget(
        element,
        createWidgetMountProps({
          integrationName: 'show_order',
          attributes: { order_id: 'order-12345' },
          locale: 'en',
          request: respondWith(ORDER),
          close,
        }),
      )
      unmount = () => handle.unmount()
    })

    await userEvent.click(await screen.findByRole('button', { name: 'Ask about this order' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(close).toHaveBeenCalledTimes(2))
    expect(close).toHaveBeenLastCalledWith({ action: 'ask_about_order', order_id: 'order-12345' })
  })

  it('treats a response that is not an order as an error', async () => {
    mount(vi.fn().mockResolvedValue({ status: 200, data: { unexpected: true } }))

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('offers a retry when the order fails to load', async () => {
    mount(vi.fn().mockRejectedValue(new WidgetRequestError('Timeout', 'timeout')))

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('speaks Czech in a Czech chat window', async () => {
    mount(respondWith(ORDER), { locale: 'cs' })

    expect(await screen.findByRole('heading', { name: 'Objednávka order-12345' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Na cestě')
  })
})

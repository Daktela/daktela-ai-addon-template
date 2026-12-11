import {
  WidgetRequestError,
  type WidgetRequest,
  type WidgetRequestFunction,
} from '@coworkers/cw-addons-widget-sdk'
import type { WidgetAttributes } from '@coworkers/cw-addons-widget-sdk/react'
import { z } from 'zod'

// Mirrors server/orders/models.py. For a bigger API, generate this from
// GET /openapi-widget.json with Orval instead - see docs/15-widgets.md.
export type OrderStatus = 'confirmed' | 'packed' | 'in_transit' | 'delivered'

export interface OrderItem {
  name: string
  quantity: number
  unit_price: number
}

export interface DeliverySlot {
  id: string
  day: string
  window: string
}

export interface Order {
  order_id: string
  status: OrderStatus
  currency: string
  items: OrderItem[]
  delivery: DeliverySlot
  delivery_options: DeliverySlot[]
}

// A host can answer an addon error as a response with its status, not as a
// thrown error. Treat both the same way.
export const requestData = async <T>(request: WidgetRequestFunction, call: WidgetRequest): Promise<T> => {
  const response = await request<T>(call)
  if (response.status >= 400) {
    throw new WidgetRequestError(`${call.method} ${call.path} failed`, 'http_error', response.status)
  }
  return response.data
}

export const orderPath = (orderId: string) => `/api/widget/orders/${encodeURIComponent(orderId)}` as const

// The arguments the agent passed to the `show_order` tool. The agent is a
// language model, so check them before the widget trusts them.
const attributesSchema = z.object({ order_id: z.string().min(1) })

export type OrderWidgetAttributes = z.infer<typeof attributesSchema>

export const parseOrderWidgetAttributes = (value: WidgetAttributes): OrderWidgetAttributes =>
  attributesSchema.parse(value)

// What the widget tells the agent when it closes. The agent sees it as
// "Widget lifecycle event (JSON): {...}" and continues the conversation.
export type OrderWidgetResult =
  | { action: 'delivery_moved'; order_id: string; from: string; to: string }
  | { action: 'ask_about_order'; order_id: string }

export const STATUS_STEPS: OrderStatus[] = ['confirmed', 'packed', 'in_transit', 'delivered']

const TEXT = {
  en: {
    order: 'Order',
    status: { confirmed: 'Confirmed', packed: 'Packed', in_transit: 'On the way', delivered: 'Delivered' },
    total: 'Total',
    delivery: 'Delivery',
    change: 'Change',
    cancel: 'Cancel',
    move: 'Move delivery',
    moving: 'Moving…',
    ask: 'Ask about this order',
    loading: 'Loading the order…',
    notFound: 'This order was not found. Check the order number in the chat.',
    loadError: 'The order could not be loaded.',
    moveError: 'The delivery could not be moved. Try another time.',
    retry: 'Try again',
  },
  cs: {
    order: 'Objednávka',
    status: { confirmed: 'Přijatá', packed: 'Zabalená', in_transit: 'Na cestě', delivered: 'Doručená' },
    total: 'Celkem',
    delivery: 'Doručení',
    change: 'Změnit',
    cancel: 'Zrušit',
    move: 'Přesunout doručení',
    moving: 'Přesouvám…',
    ask: 'Zeptat se na objednávku',
    loading: 'Načítám objednávku…',
    notFound: 'Objednávka nebyla nalezena. Zkontrolujte číslo objednávky v chatu.',
    loadError: 'Objednávku se nepodařilo načíst.',
    moveError: 'Doručení se nepodařilo přesunout. Zkuste jiný čas.',
    retry: 'Zkusit znovu',
  },
}

export type OrderWidgetText = (typeof TEXT)['en']

export const orderWidgetText = (locale: string): OrderWidgetText =>
  locale.toLowerCase().startsWith('cs') ? TEXT.cs : TEXT.en

export const formatSlot = (slot: DeliverySlot, locale: string): string => {
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(`${slot.day}T12:00:00`),
  )
  return `${day}, ${slot.window.replace('-', '–')}`
}

// The agent writes the date in the language of the conversation, so give it
// the plain values and not a text formatted for one locale.
export const slotForAgent = (slot: DeliverySlot): string => `${slot.day} ${slot.window}`

export const formatMoney = (amount: number, currency: string, locale: string): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)

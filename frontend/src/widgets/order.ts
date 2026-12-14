import {
  WidgetRequestError,
  type WidgetRequest,
  type WidgetRequestFunction,
} from '@coworkers/cw-addons-widget-sdk'
import type { WidgetAttributes } from '@coworkers/cw-addons-widget-sdk/react'
import { z } from 'zod'

// Mirrors server/orders/models.py. For a bigger API, generate the client
// from GET /openapi-widget.json with Orval instead - see docs/15-widgets.md.
export const STATUS_STEPS = ['confirmed', 'packed', 'in_transit', 'delivered'] as const

const deliverySlotSchema = z.object({ id: z.string(), day: z.string(), window: z.string() })

export const orderSchema = z.object({
  order_id: z.string(),
  status: z.enum(STATUS_STEPS),
  currency: z.string(),
  items: z.array(z.object({ name: z.string(), quantity: z.number(), unit_price: z.number() })),
  delivery: deliverySlotSchema,
  delivery_options: z.array(deliverySlotSchema),
})

export type Order = z.infer<typeof orderSchema>
export type DeliverySlot = z.infer<typeof deliverySlotSchema>

// The chat window throws on an addon error, but the SDK's WidgetDevHost
// (widget.html) returns the error as a response. Treat both the same way, and
// check the JSON before the widget trusts it.
export const requestData = async <T>(
  request: WidgetRequestFunction,
  call: WidgetRequest,
  schema: z.ZodType<T>,
): Promise<T> => {
  const response = await request(call)
  if (response.status >= 400) {
    throw new WidgetRequestError(`${call.method} ${call.path} failed`, 'http_error', response.status)
  }
  return schema.parse(response.data)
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
    closeError: 'The chat did not get your answer.',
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
    closeError: 'Chat vaši odpověď nedostal.',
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
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)

import { WidgetRequestError } from '@coworkers/cw-addons-widget-sdk'
import { useWidgetHost, type WidgetComponentProps } from '@coworkers/cw-addons-widget-sdk/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import {
  formatMoney,
  formatSlot,
  slotForAgent,
  type Order,
  orderPath,
  orderSchema,
  orderWidgetText,
  type OrderWidgetAttributes,
  type OrderWidgetResult,
  STATUS_STEPS,
} from './order'
import styles from './orderWidget.css?inline'
import { requestData } from './request'

// The widget runs in a Shadow Root inside the chat window, so the page's CSS
// does not reach it and its CSS does not leak out. Plain CSS with the host's
// `--cw-widget-*` variables keeps it in the chat window's colours and font.
export function OrderWidget({ attributes, locale, readOnly }: WidgetComponentProps<OrderWidgetAttributes>) {
  const host = useWidgetHost()
  const text = orderWidgetText(locale)

  // `request()` is the only way out of the widget: the chat window sends it to
  // bot-platform, which proxies it to this addon's /api/widget/* routes.
  const order = useQuery({
    queryKey: [orderPath(attributes.order_id)],
    queryFn: () =>
      requestData(host.request, { method: 'GET', path: orderPath(attributes.order_id) }, orderSchema),
    retry: false,
  })

  return (
    <section className="order-widget" aria-label={`${text.order} ${attributes.order_id}`}>
      <style>{styles}</style>
      {order.isPending && (
        <p className="order-widget__state" role="status">
          {text.loading}
        </p>
      )}
      {order.isError && (
        <div className="order-widget__state" role="alert">
          {isNotFound(order.error) ? (
            text.notFound
          ) : (
            <>
              {text.loadError}{' '}
              <button type="button" className="order-widget__link" onClick={() => void order.refetch()}>
                {text.retry}
              </button>
            </>
          )}
        </div>
      )}
      {order.data && <OrderCard order={order.data} locale={locale} readOnly={readOnly} />}
    </section>
  )
}

function OrderCard({ order, locale, readOnly }: { order: Order; locale: string; readOnly: boolean }) {
  const host = useWidgetHost()
  const queryClient = useQueryClient()
  const text = orderWidgetText(locale)
  const [picking, setPicking] = useState(false)
  const [slotId, setSlotId] = useState(order.delivery_options[0]?.id ?? '')

  const total = order.items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
  const money = (amount: number) => formatMoney(amount, order.currency, locale)
  // Closing hands the conversation back to the agent. When it fails, the
  // agent never learns what the customer did, so offer to send it again.
  const finish = useMutation({ mutationFn: (result: OrderWidgetResult) => host.close(result) })

  // Change data through the addon's API first, then close the widget with a
  // short event that tells the agent what happened.
  const move = useMutation({
    mutationFn: () =>
      requestData(
        host.request,
        { method: 'POST', path: `${orderPath(order.order_id)}/delivery`, body: { slot_id: slotId } },
        orderSchema,
      ),
    onSuccess: (moved) => {
      // The card stays in the chat history: show the new delivery time there.
      queryClient.setQueryData([orderPath(order.order_id)], moved)
      setPicking(false)
      finish.mutate({
        action: 'delivery_moved',
        order_id: order.order_id,
        from: slotForAgent(order.delivery),
        to: slotForAgent(moved.delivery),
      })
    },
  })

  const currentStep = STATUS_STEPS.indexOf(order.status)

  return (
    <>
      <header className="order-widget__header">
        <h3>
          {text.order} {order.order_id}
        </h3>
        <span className="order-widget__status">{text.status[order.status]}</span>
      </header>

      <ol className="order-widget__progress" aria-label={text.status[order.status]}>
        {STATUS_STEPS.map((step, index) => (
          <li
            key={step}
            className={index <= currentStep ? 'is-done' : undefined}
            aria-current={index === currentStep ? 'step' : undefined}
          >
            <span className="order-widget__sr-only">{text.status[step]}</span>
          </li>
        ))}
      </ol>

      <table className="order-widget__items">
        <tbody>
          {order.items.map((item) => (
            <tr key={item.name}>
              <td>
                {item.quantity > 1 && <span className="order-widget__quantity">{item.quantity}× </span>}
                {item.name}
              </td>
              <td>{money(item.quantity * item.unit_price)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{text.total}</th>
            <td>{money(total)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="order-widget__delivery">
        <div>
          <div className="order-widget__label">{text.delivery}</div>
          <div className="order-widget__value">{formatSlot(order.delivery, locale)}</div>
        </div>
        {!readOnly && !picking && !move.isSuccess && order.delivery_options.length > 0 && (
          <button type="button" className="order-widget__link" onClick={() => setPicking(true)}>
            {text.change}
          </button>
        )}
      </div>

      {!readOnly && picking && (
        <form
          className="order-widget__slots"
          onSubmit={(event) => {
            event.preventDefault()
            move.mutate()
          }}
        >
          <fieldset>
            <legend className="order-widget__sr-only">{text.delivery}</legend>
            {order.delivery_options.map((slot) => (
              <label key={slot.id}>
                <input
                  type="radio"
                  name="slot"
                  value={slot.id}
                  checked={slotId === slot.id}
                  onChange={() => setSlotId(slot.id)}
                />
                {formatSlot(slot, locale)}
              </label>
            ))}
          </fieldset>
          {move.isError && (
            <p className="order-widget__error" role="alert">
              {text.moveError}
            </p>
          )}
          <div className="order-widget__actions">
            <button type="submit" className="order-widget__primary" disabled={move.isPending}>
              {move.isPending ? text.moving : text.move}
            </button>
            <button type="button" className="order-widget__link" onClick={() => setPicking(false)}>
              {text.cancel}
            </button>
          </div>
        </form>
      )}

      {!readOnly && finish.isError && (
        <p className="order-widget__error" role="alert">
          {text.closeError}{' '}
          <button
            type="button"
            className="order-widget__link"
            onClick={() => finish.variables && finish.mutate(finish.variables)}
          >
            {text.retry}
          </button>
        </p>
      )}

      {!readOnly && !picking && !move.isSuccess && (
        <button
          type="button"
          className="order-widget__secondary"
          disabled={finish.isPending}
          onClick={() => finish.mutate({ action: 'ask_about_order', order_id: order.order_id })}
        >
          {text.ask}
        </button>
      )}
    </>
  )
}

const isNotFound = (error: unknown) => error instanceof WidgetRequestError && error.status === 404

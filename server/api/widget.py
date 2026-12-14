"""The addon's HTTP API for its chat widgets.

The widget never calls the addon directly. It calls `request()` from the
widget SDK, the chat window sends that to bot-platform, and bot-platform
proxies it here. Only paths under `/api/widget/` pass.

`WidgetRequestContextDep` validates `X-Api-Key` and reads the tenant headers,
plus the headers that tie the request to one widget in one discussion:
`X-Discussion-Id`, `X-Message-Id` (the widget invocation) and `X-Request-Id`.

This API faces the customer. While a widget is open, the customer's browser
can send any path and body under `/api/widget/`, not only what the widget
sends. The tenant headers say which bot it is, not who the customer is. So
each route calls `authorize_order()` before it reads or changes an order.

These routes are tagged `widget`, so `GET /openapi-widget.json` (registered
in `server/app.py`) exposes them alone - the schema for a generated client.
"""

from cw_addons.tenant_dep import WidgetRequestContextDep
from fastapi import APIRouter, HTTPException
from loguru import logger

from server.orders.authorization import authorize_order
from server.orders.models import Order, RescheduleDeliveryRequest
from server.orders.service import OrderNotFoundError, UnknownDeliverySlotError, find_order, reschedule_delivery

widget_router = APIRouter(prefix="/api/widget", tags=["widget"])


@widget_router.get("/orders/{order_id}", operation_id="getWidgetOrder")
async def get_order(order_id: str, context: WidgetRequestContextDep) -> Order:
    authorize_order(context, order_id)
    order = find_order(context.tenant, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")

    logger.info("Order widget loaded {} in discussion {}", order_id, context.discussion_id)
    return order


@widget_router.post("/orders/{order_id}/delivery", operation_id="rescheduleWidgetOrderDelivery")
async def reschedule_order_delivery(
    order_id: str,
    body: RescheduleDeliveryRequest,
    context: WidgetRequestContextDep,
) -> Order:
    authorize_order(context, order_id)
    try:
        updated = reschedule_delivery(context.tenant, order_id, body.slot_id)
    except OrderNotFoundError as error:
        raise HTTPException(status_code=404, detail="Order not found") from error
    except UnknownDeliverySlotError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error

    logger.info("Order widget moved {} to {} in discussion {}", order_id, body.slot_id, context.discussion_id)
    return updated

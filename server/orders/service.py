"""Example order data, so that the tool and the widget have something to show.

Replace this module with calls to your shop's API (chapter 7). The rest of the
addon - the `order_lookup` tool, the widget API and the widget itself - only
uses `find_order()` and `reschedule_delivery()`.

Every order ID in the format `order-<digits>` exists, and the dates move with
today, so the demo never shows a delivery in the past. A moved delivery is kept
in the memory of this process, per tenant, so that the agent, the widget and
the chat history agree. It is lost on restart, it is not shared between
replicas, and only the last `MAX_MOVED_DELIVERIES` moves are kept: a real addon
writes the new delivery slot to the shop.
"""

import re
from datetime import date, timedelta

from cw_addons.modules.models import Tenant

from server.orders.models import DeliverySlot, Order, OrderItem, OrderStatus

ORDER_ID_PATTERN = re.compile(r"order-\d{1,12}")
MAX_MOVED_DELIVERIES = 1000

type _OrderKey = tuple[str, int, str]

_moved_deliveries: dict[_OrderKey, DeliverySlot] = {}


class OrderNotFoundError(LookupError):
    pass


class UnknownDeliverySlotError(ValueError):
    pass


def find_order(tenant: Tenant, order_id: str) -> Order | None:
    if not ORDER_ID_PATTERN.fullmatch(order_id):
        return None

    day = date.today()
    order = Order(
        order_id=order_id,
        status=OrderStatus.IN_TRANSIT,
        currency="CZK",
        items=[
            OrderItem(name="Trail running shoes", quantity=1, unit_price=2490),
            OrderItem(name="Merino socks", quantity=2, unit_price=290),
        ],
        delivery=_slot(day + timedelta(days=2), "08:00-12:00"),
        delivery_options=[
            _slot(day + timedelta(days=2), "16:00-20:00"),
            _slot(day + timedelta(days=3), "08:00-12:00"),
            _slot(day + timedelta(days=3), "16:00-20:00"),
        ],
    )

    moved = _moved_deliveries.get(_key(tenant, order_id))
    return order if moved is None else _with_delivery(order, moved)


def reschedule_delivery(tenant: Tenant, order_id: str, slot_id: str) -> Order:
    order = find_order(tenant, order_id)
    if order is None:
        message = f"Order {order_id!r} does not exist"
        raise OrderNotFoundError(message)

    slot = next((option for option in order.delivery_options if option.id == slot_id), None)
    if slot is None:
        message = f"Slot {slot_id!r} is not offered for {order.order_id}"
        raise UnknownDeliverySlotError(message)

    key = _key(tenant, order_id)
    _moved_deliveries.pop(key, None)
    _moved_deliveries[key] = slot
    while len(_moved_deliveries) > MAX_MOVED_DELIVERIES:
        del _moved_deliveries[next(iter(_moved_deliveries))]
    return _with_delivery(order, slot)


def _with_delivery(order: Order, slot: DeliverySlot) -> Order:
    """Move the delivery to `slot`; the old slot becomes an option again."""
    options = [order.delivery, *(option for option in order.delivery_options if option.id != slot.id)]
    return order.model_copy(
        update={"delivery": slot, "delivery_options": sorted(options, key=lambda option: option.id)}
    )


def _key(tenant: Tenant, order_id: str) -> _OrderKey:
    return (tenant.customer, tenant.instance_id, order_id)


def _slot(day: date, window: str) -> DeliverySlot:
    return DeliverySlot(id=f"{day.isoformat()}_{window}", day=day, window=window)

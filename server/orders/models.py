"""The order shape that the `order_lookup` tool and the order widget share."""

from datetime import date
from enum import StrEnum

from pydantic import BaseModel, Field


class OrderStatus(StrEnum):
    CONFIRMED = "confirmed"
    PACKED = "packed"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"


class OrderItem(BaseModel):
    name: str
    quantity: int
    unit_price: float


class DeliverySlot(BaseModel):
    id: str
    day: date
    window: str = Field(description="Local time window, for example `08:00-12:00`.")


class Order(BaseModel):
    order_id: str
    status: OrderStatus
    currency: str
    items: list[OrderItem]
    delivery: DeliverySlot
    delivery_options: list[DeliverySlot] = Field(description="Slots the customer can move the delivery to.")


class RescheduleDeliveryRequest(BaseModel):
    slot_id: str

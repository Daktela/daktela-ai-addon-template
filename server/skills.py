from cw_addons.modules.models import Tenant
from cw_addons.skills import AddonSkill

from server.profile import AddonProfile, addon_profile


async def get_skills(tenant: Tenant) -> list[AddonSkill]:
    # The `show_order` widget exists only in the full profile, see
    # server/integrations/catalog/show_order.py.
    if addon_profile() is AddonProfile.FULL:
        instructions = (
            "Ask for the order number if it is missing. Use order_lookup and explain its returned status without "
            "inventing delivery dates. Then call show_order, so that the customer sees the order and can move its "
            "delivery. When the widget closes, read its event: confirm a moved delivery, or answer the question about "
            "the order."
        )
        tools = ["order_lookup", "show_order"]
    else:
        instructions = (
            "Ask for the order number if it is missing. Use order_lookup and explain its returned status without "
            "inventing delivery dates."
        )
        tools = ["order_lookup"]

    return [
        AddonSkill(
            key="order_status",
            name="Order status",
            load_when="The customer asks about an order or its delivery.",
            instructions=instructions,
            tools=tools,
        )
    ]

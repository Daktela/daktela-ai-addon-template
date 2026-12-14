"""A widget integration: a tool that opens a UI in the chat window.

Demonstrates : giving the customer a rich, clickable answer instead of text.
Documented in: docs/15-widgets.md
Change first : `arguments`, then the React component the widget renders
               (`frontend/src/widgets/OrderWidget.tsx`).

A widget has no `execute()`. When the agent calls it, the platform opens the
widget in the chat window and passes it these arguments. The widget loads its
data from the addon's own `/api/widget/*` routes (`server/api/widget.py`) and
hands control back to the agent when the customer is done.

The widget bundle exists only in the `full` profile, so the `basic` profile
does not declare the integration. The catalog loader then logs that the file
has no integration class and skips it.
"""

from cw_addons.integrations.integration import WidgetIntegration
from cw_addons.modules.models import InstanceTypeEnum, LangString, ToolArguments, ToolAttributeTypeEnum

from server.profile import AddonProfile, addon_profile

if addon_profile() is AddonProfile.FULL:

    class ShowOrderIntegration(WidgetIntegration):
        name = "show_order"
        """Also the key of the React component in `frontend/src/widgets/registry.ts`."""
        version = "v1"

        icon = "🧾"
        title = LangString(en="Show Order", cs="Zobrazit objednávku")
        description = (
            "Show the customer an interactive card of one order: its items, delivery progress and delivery time. "
            "In the card the customer can move the delivery to another time or ask about the order. "
            "Use it after order_lookup found the order. Requires the order ID `order-` followed by digits, for example `order-12345` or `order-777`."
        )

        # Only a chat window can render a widget. A voice bot never gets the tool.
        enabled_types = [InstanceTypeEnum.chatbot]

        arguments = [
            ToolArguments(
                name="order_id",
                description="The order identifier, `order-` followed by digits, for example `order-12345` or `order-777`.",
                type=ToolAttributeTypeEnum.string,
                required=True,
            ),
        ]

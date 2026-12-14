"""Who may see and change an order from a chat widget.

The demo lets every chat customer see and move every order, because its
orders are not real. Do not copy that. A real addon checks here that the order
belongs to the customer of this discussion, for example:

* `context.user_token` is set when the chat window signed the customer in.
  Ask your shop who that customer is and compare it with the order.
* Without a signed-in customer, allow only the orders that the agent showed
  in this discussion, and store them when the tool call happens.

Raise `HTTPException(403)` when the check fails.
"""

from cw_addons.tenant_dep import WidgetRequestContext


def authorize_order(context: WidgetRequestContext, order_id: str) -> None:
    _ = (context, order_id)

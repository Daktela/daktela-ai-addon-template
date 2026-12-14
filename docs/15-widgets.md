# 15. Chat widgets

A **widget** is a small React UI that the AI agent opens in the chat window. Use it when text is not
enough: a card with an order, a list of products, a form, a choice between dates. The customer clicks
in the widget, and the agent continues the conversation from the result.

Worked example: the `show_order` widget. It shows one order with its items, delivery progress and
delivery time. The customer can move the delivery to a different time or ask about the order.

| Part | File |
|---|---|
| The tool that the agent calls | `server/integrations/catalog/show_order.py` |
| The API that the widget calls | `server/api/widget.py`, access check in `server/orders/authorization.py` |
| The example order data | `server/orders/` (a moved delivery stays in process memory, per tenant) |
| The React component | `frontend/src/widgets/OrderWidget.tsx`, `orderWidget.css`, `order.ts` |
| Integration name → component | `frontend/src/widgets/registry.ts` |
| Calls to the addon, with a check of the JSON | `frontend/src/widgets/request.ts` |
| The entry point of the chat window | `frontend/src/mountWidget.ts` |
| The skill that uses it | `server/skills.py` |

Widgets need the `full` profile: the widget is part of the frontend bundle, and the `basic` image has
no bundle. In the `basic` profile the addon declares no widget integration and `has_widgets` is
`false`.

## What happens in a conversation

```mermaid
sequenceDiagram
    participant C as Customer (chat window)
    participant P as bot-platform
    participant A as Agent (LLM)
    participant D as Addon

    A->>P: call tool show_order(order_id)
    P->>C: widget message (addon, version, show_order, arguments)
    C->>P: GET addon bundle (dist/addonBundle.js)
    C->>C: mountWidget(element, props)
    C->>P: request GET /api/widget/orders/order-12345
    P->>D: GET /api/widget/orders/order-12345 + tenant and widget headers
    D-->>C: order JSON
    C->>P: close({action: "delivery_moved", ...})
    P->>A: new turn with the widget event
    A-->>C: "Your delivery is moved to Thursday morning."
```

1. The agent calls the widget integration like any other tool. A `WidgetIntegration` has no
   `execute()`: the platform does not call the addon. It stops the agent's turn and sends a widget
   message to the chat window.
2. The chat window loads the addon bundle and calls `mountWidget` with the integration name and the
   arguments of the tool call.
3. The widget loads its data with `request()`. The chat window sends the request to bot-platform, and
   bot-platform proxies it to the addon. Only paths under `/api/widget/` pass.
4. The widget calls `close(message)` when the customer is done. The platform starts a new agent turn,
   and the agent gets the message as `Widget lifecycle event (JSON): {...}`.

## The integration

```python
class ShowOrderIntegration(WidgetIntegration):
    name = "show_order"
    version = "v1"
    title = LangString(en="Show Order", cs="Zobrazit objednávku")
    description = "Show the customer an interactive card of one order: ..."
    enabled_types = [InstanceTypeEnum.chatbot]
    arguments = [ToolArguments(name="order_id", ..., type=ToolAttributeTypeEnum.string, required=True)]
```

- `name` is also the key of the React component in `registry.ts`. If the two names are different,
  the widget does not mount.
- `description` is a prompt, the same as for a function integration ([chapter 8](08-integrations-and-tool-calls.md)).
  Tell the agent when to open the widget and what the customer can do in it.
- `enabled_types = [InstanceTypeEnum.chatbot]`: only a chat window can show a widget.
- Give the widget only IDs in its arguments, never prices, names or URLs. The agent is a language
  model and can invent them. The widget loads the real data from your API.
- Use only primitive argument types. For a list, use a string with JSON in it and parse it in the
  widget.

`server/app.py` sets `has_widgets=is_full` in `Settings(...)`. This tells the platform that the addon
serves a widget bundle.

## The widget API

```python
widget_router = APIRouter(prefix="/api/widget", tags=["widget"])

@widget_router.get("/orders/{order_id}", operation_id="getWidgetOrder")
async def get_order(order_id: str, context: WidgetRequestContextDep) -> Order: ...
```

`WidgetRequestContextDep` validates `X-Api-Key` and gives you the tenant and the widget context:

| Field | Header | What it is |
|---|---|---|
| `tenant` | `X-Customer`, `X-Instance-Id`, ... | The instance, the same as `TenantDep` |
| `discussion_id` | `X-Discussion-Id` | The conversation |
| `invocation_id` | `X-Message-Id` | This one widget in the conversation |
| `request_id` | `X-Request-Id` | This one request |
| `user_token` | `X-User-Token` | The chat user, when the chat window has one |

Scope every query by `context.tenant`. The browser cannot set these headers: the platform adds them.

**The widget API faces the customer.** While a widget is open, the customer's browser can send any
path and body under `/api/widget/`, not only the requests your widget sends. The tenant says which bot
it is, not who the customer is. So check, before each read or change, that the customer may see this
data: `server/orders/authorization.py` is the place for it. The example lets everybody see every
order, because its orders are not real. A real addon compares the order with the signed-in chat user
(`context.user_token`), or allows only the orders that the agent showed in this discussion.

The routes are tagged `widget`, so `GET /openapi-widget.json` shows them alone. For a bigger API,
generate a typed client from it with Orval and the SDK mutator `useWidgetOrvalMutator` from
`@coworkers/cw-addons-widget-sdk/orval`. The example is small, so `order.ts` writes its types by
hand.

## The React side

`frontend/src/mountWidget.ts` is the second entry point of the federation bundle, next to
`mountConfiguration`:

```ts
export { protocolVersion } from '@coworkers/cw-addons-widget-sdk'
export const mountWidget = createMountWidget(widgetRegistry)
```

The SDK `@coworkers/cw-addons-widget-sdk` does the contract with the chat window. Each widget gets
its own React root and React Query client. In the component, `useWidgetHost()` gives you:

| | |
|---|---|
| `request({ method, path, query?, body? })` | Call your `/api/widget/*` routes. Throws `WidgetRequestError` with `code` and `status`. |
| `close(message?)` | Close the widget and give `message` to the agent. |
| `sendEvent(message)` | Give `message` to the agent and keep the widget open. |
| `uploadFile(file)` | Upload a file through the platform. |
| `locale` | The language of the chat window, for example `cs`. |
| `readOnly` | `true` when the widget is in the history of the chat. Show the data, hide the actions. |

Rules for the component:

- **The widget is in a Shadow Root.** The CSS of the page does not reach it, and Material UI from the
  configuration page does not work there without extra set-up. Use plain CSS, imported with `?inline`
  and rendered in a `<style>` element, and the host variables `--cw-widget-primary-color`,
  `--cw-widget-text-color`, `--cw-widget-border-color`, `--cw-widget-font-family`.
- **Change data through your API, then close.** `OrderWidget` sends `POST .../delivery` and closes with
  the result only when the addon accepted the change. Do not let the agent do a change that the
  customer selected in the widget.
- **Keep the close message short and plain.** It goes into the prompt of the agent. Put in the action
  and the values the agent must say to the customer:
  `{"action": "delivery_moved", "order_id": "order-12345", "from": "2026-12-13 08:00-12:00", "to": "2026-12-14 16:00-20:00"}`. Give dates as plain values, not text formatted for one language: the agent writes them in the language of the conversation.
- **Handle the read-only state.** The chat shows old widgets in the history. They must not send
  requests that change data.
- **Write the text for each language you support.** The example has English and Czech in `order.ts`.

## Tell the agent what to do with the widget

A widget alone does nothing: the agent must call it. The **Order status** skill in `server/skills.py`
lists `show_order` in its tools and tells the agent when to open it and how to read the close event.
Write the same in your own skill or in the agent prompt.

## Add a widget of your own

Copy `show_order`. A new widget touches these places; the first test run tells you about any you missed.

1. `server/integrations/catalog/<name>.py`: the `WidgetIntegration`, inside the same
   `if addon_profile() is AddonProfile.FULL:` as `show_order.py`.
2. `server/api/widget.py`: its routes under `/api/widget/`, tagged `widget`. Each route checks
   access first. Write one authorize function for each kind of data, next to that data, as
   `server/orders/authorization.py` does for orders.
3. `frontend/src/widgets/<Name>Widget.tsx` and `<name>.ts`: the component, a zod schema for each
   response, `parseAttributes` for the tool arguments. Call the addon with `requestData` from
   `frontend/src/widgets/request.ts`.
4. `frontend/src/widgets/registry.ts`: one `defineWidget` entry. Its `integrationName` is the `name`
   of the integration.
5. `server/skills.py`: a skill, or a line in an existing one, that tells the agent when to open the
   widget. `AddonSkill.tools` must name integrations that the manifest declares.
6. Tests that list the whole surface and need the new names: `unit_tests/test_skills.py` (skills
   and their tools), `unit_tests/test_widget.py` (`/openapi-widget.json` routes),
   `unit_tests/test_manifest.py`.

After a successful action, hide the action controls of the widget, as `OrderWidget` does after a
move: the widget stays in the chat until the host makes it read-only.

## Run it locally

Without the platform:

```bash
make backend           # terminal 1
make frontend          # terminal 2, then open http://localhost:5173/widget.html
```

`widget.html` mounts the widget with the SDK's `WidgetDevHost`: in a Shadow Root, like the chat
window, with an inspector that logs each request, event and close. The Vite proxy sends the requests
to the local backend with the headers that the platform adds. `?widget=` picks the integration (default
`show_order`), `?locale=` the language, and every other parameter becomes an argument of the tool:
`/widget.html?widget=show_order&order_id=order-777&locale=cs`.

In the platform:

1. Build the bundle (`make frontend-build`) and run the backend in the `full` profile.
2. Register or synchronize the addon ([chapter 3](03-connect-to-bot-platform.md)). After you change the
   widget, increase `ADDON_VERSION`: the chat window caches the bundle by version.
3. In the builder, add an LLM Agent and select the **Order status** skill.
4. Open the chat window of the instance and ask about an order, for example "Where is my order
   order-12345?".

The old chat preview of the builder cannot show widgets. It shows the text fallback.

## Tests

- `unit_tests/test_widget.py`: the manifest entry, the widget API with its headers, the errors.
- `frontend/tests/orderWidget.test.tsx`: mounts the widget through `createMountWidget` with a mock
  `request` and `close` (helpers from `@coworkers/cw-addons-widget-sdk/testing`), and checks the
  requests and the close message.
- `frontend/tests/federationBundle.test.ts`: the bundle exposes `./mountWidget`, and
  `dist/addonBundle.js` is where the chat window looks for it.

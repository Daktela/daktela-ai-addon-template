"""The addon's HTTP API for the configuration windows of its modules.

A configuration window cannot call the addon itself: the builder shows it in
a sandboxed iframe whose CSP blocks fetch. The window asks the builder with
`addonRequest`, and bot-platform proxies the request here. Only `GET` and
`POST` on paths under `/api/module-config/` pass, and the path must not
have a query string: put parameters into the path or into a `POST` body.

The platform adds the tenant headers, as for the configuration page, plus
`X-Module-Name` with the module that opened the window (this example does not
need it).
"""

from cw_addons.tenant_dep import TenantDep
from fastapi import APIRouter
from pydantic import BaseModel

module_config_router = APIRouter(prefix="/api/module-config", tags=["module-config"])


class GreetingSuggestion(BaseModel):
    text: str


SUGGESTIONS = {
    "cs": ["Dobrý den, jak vám mohu pomoci?", "Ahoj! S čím potřebujete poradit?", "Vítejte v Demo shopu."],
    "en": ["Hello, how can I help you?", "Hi! What do you need help with?", "Welcome to Demo shop."],
}


@module_config_router.get(
    "/greeting_picker/suggestions/{locale}",
    operation_id="getGreetingSuggestions",
)
async def get_greeting_suggestions(locale: str, _tenant: TenantDep) -> list[GreetingSuggestion]:
    """`TenantDep` checks `X-Api-Key`. A real addon loads these options from
    its own data, scoped by the tenant."""
    texts = SUGGESTIONS["cs"] if locale.lower().startswith("cs") else SUGGESTIONS["en"]
    return [GreetingSuggestion(text=text) for text in texts]

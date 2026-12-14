"""A module with its own configuration window in the builder.

Demonstrates : `config_ui = True` - your React page replaces the generated
               attribute form in the builder's node inspector.
Documented in: docs/16-module-configuration-window.md
Change first : `input_attributes`, then the page in
               `frontend/src/moduleConfig/GreetingPickerConfig.tsx`.

The module itself is as small as `hello_world`. Only the way the flow designer
fills in its attributes is different: a page of the addon, in a sandboxed
iframe, that can load data from the addon and saves the attributes through
the builder.

The window is part of the frontend bundle, so only the `full` profile turns it
on. In the `basic` profile the builder shows the usual generated form.
"""

from typing import override

from cw_addons.modules.models import (
    LangString,
    MessageAction,
    ModuleResponses,
    OutputPortAction,
    OutputPortStatic,
    StringAttribute,
)
from cw_addons.modules.module import Module
from pydantic import BaseModel

from server.profile import AddonProfile, addon_profile


class GreetingPickerAttributes(BaseModel):
    greeting: str


class GreetingPickerModule(Module[GreetingPickerAttributes]):
    attributes: GreetingPickerAttributes

    name = "greeting_picker"
    version = "v1"
    public = True

    config_ui = addon_profile() is AddonProfile.FULL
    """The builder loads `dist/module-config/index.html` for this module instead
    of its generated form. Read when the catalog loads, like the profile."""

    icon = "🎛️"
    category = LangString(en="Examples", cs="Příklady")
    title = LangString(en="Greeting Picker", cs="Výběr pozdravu")
    short_description = LangString(
        en="Sends a greeting picked in its own configuration window.",
        cs="Pošle pozdrav vybraný ve vlastním konfiguračním okně.",
    )
    description = LangString(
        en="Shows how a module replaces the generated attribute form with its own page in the builder.",
        cs="Ukazuje, jak modul nahradí vygenerovaný formulář atributů vlastní stránkou v builderu.",
    )

    # The window saves into these attributes, and the platform still checks the
    # saved values against them. Declare every attribute the window writes.
    input_attributes = [
        StringAttribute(
            name="greeting",
            title=LangString(en="Greeting", cs="Pozdrav"),
            description=LangString(en="Text sent to the customer.", cs="Text, který se pošle zákazníkovi."),
            default_value="Hello!",
            required=True,
        ),
    ]

    output_ports = [
        OutputPortStatic(
            name="done",
            title=LangString(en="Done", cs="Hotovo"),
            description=LangString(en="Always taken.", cs="Vždy."),
        ),
    ]

    @override
    async def execute(self) -> ModuleResponses:
        return ModuleResponses(
            actions=[MessageAction(text=self.attributes.greeting), OutputPortAction(name="done")],
            sequence=self.discussion.sequence + 1,
        )

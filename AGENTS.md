# Agent guide

This repository is a template for Daktela AI addons: a Python service (FastAPI, `cw-addons` SDK) and
an optional React frontend. Read `README.md` for the overview and `docs/README.md` for the guide.
This file maps a task to the place to start.

## Where each feature lives

| Task | Start here | Worked example |
|---|---|---|
| A node in the builder | [docs/04](docs/04-your-first-module.md) | `server/modules/catalog/hello_world.py` |
| A tool the AI agent calls | [docs/08](docs/08-integrations-and-tool-calls.md) | `server/integrations/catalog/order_lookup.py` |
| A skill an agent can select | [docs/08](docs/08-integrations-and-tool-calls.md) | `server/skills.py` |
| A searchable select | [docs/09](docs/09-dynamic-lists.md) | `server/dynamic_lists/catalog/` |
| The settings page of the addon | [docs/10](docs/10-configuration-page.md) | `frontend/src/mountConfiguration.tsx` |
| A UI the agent opens in the chat window | [docs/15](docs/15-widgets.md), section "Add a widget of your own" | `show_order` |
| Your own form for a module node in the builder | [docs/16](docs/16-module-configuration-window.md), section "Add a window to a module" | `greeting_picker` |

Every catalog file has a docstring with "Demonstrates", "Documented in" and "Change first".
`server/app.py` is the whole wiring in one screen.

## Rules that are easy to miss

- `ADDON_PROFILE=basic|full`. Everything that needs the frontend bundle (settings page, widgets,
  module windows) exists only in `full`. The routes are in the one `if is_full:` block of
  `server/app.py`; the catalog files that depend on the profile are listed there.
- A widget and a module window never call the addon directly. Bot-platform proxies
  `/api/widget/*` and `/api/module-config/*`. The widget API faces the customer: check access to
  each record, not only the tenant.
- Check data from outside with zod in the frontend and pydantic in the backend.
- Some tests list the whole surface (modules, integrations, skills, routes). A new item makes them
  fail until you add its name. That is on purpose.

## Checks

Run all of them before a commit, the same as CI:

```bash
make check                     # ruff, pyright, pytest, eslint, tsc, vitest - the same as CI
uv run ruff format --check .
cd frontend && corepack pnpm build && corepack pnpm test   # the bundle tests skip without a build
```

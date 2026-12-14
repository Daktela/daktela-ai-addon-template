# 16. A module configuration window

By default the builder makes the form of a module node from its `input_attributes`. When that form is
not enough (options that come from your system, a preview, a form whose fields depend on each other),
give the module its own page. The builder then shows your page in the node inspector in place of the
generated form.

Worked example: the `greeting_picker` module. Its window loads greeting suggestions from the addon and
saves the greeting the flow designer picked or typed.

| Part | File |
|---|---|
| The module | `server/modules/catalog/greeting_picker.py` |
| The API the window calls | `server/api/module_config.py` |
| The page and its build | `frontend/module-config/index.html`, `frontend/vite.module-config.config.ts` |
| Module name → component | `frontend/src/moduleConfig/main.tsx` |
| The window | `frontend/src/moduleConfig/GreetingPickerConfig.tsx` |
| The protocol with the builder | `frontend/src/moduleConfig/hostBridge.ts` |

Like the configuration page and the chat widgets, the window needs the `full` profile. In the `basic`
profile `config_ui` is `false` and the builder shows the generated form.

## How it works

```mermaid
sequenceDiagram
    participant B as Builder (node inspector)
    participant W as Window (sandboxed iframe)
    participant P as bot-platform
    participant D as Addon

    B->>P: GET /api/addon-module-config/:id/:version/index.html
    P->>D: GET /dist/module-config/index.html
    W->>B: postMessage ready
    B->>W: init {moduleName, attributes, locale} + MessagePort
    W->>B: call addonRequest GET /api/module-config/greeting_picker/suggestions/cs
    B->>P: request for the node
    P->>D: GET /api/module-config/... + tenant headers, X-Module-Name
    D-->>W: suggestions
    W->>B: call save {attributes: {greeting}}
    B->>B: validate against input_attributes, store the node
```

1. Set `config_ui = True` on the module. Keep `input_attributes`: the builder still validates the
   saved attributes against them, and the runtime still sends them to `execute()`.
2. The build writes the page to `dist/module-config/index.html`. One page serves every module with a
   window: `init.moduleName` says which module the designer opened.
3. The page runs in an iframe with an opaque origin, and its CSP blocks `fetch`. All traffic goes
   through the `MessagePort` from `init`.

## Calls to the builder

`hostBridge.ts` wraps them. Each call gets a `result` or an `error` back.

| Call | Arguments | What it does |
|---|---|---|
| `save` | `{ attributes }` | Merges the sent attributes into the stored ones, validates the result against `input_attributes` and stores the node. Returns `{ ok }`. Send only what changed. |
| `addonRequest` | `{ method, path, body? }` | Sends `GET` or `POST` to your `/api/module-config/*` route. Returns `{ status, data }`. |
| `searchContexts` | `{ search }` | Returns the names of the context variables of the instance. |
| `resize` | `{ height }` | Sets the height of the iframe. `onInit` reports it for you. |

The path of `addonRequest` must match `^/api/module-config/[A-Za-z0-9_\-/]+$`: no query string.
Put parameters into the path, as `/suggestions/{locale}` does, or into a `POST` body.

## Rules

- The builder validates the saved values against `input_attributes`. A value of a
  `SelectAttribute` must be one of its `options`. When the window offers a list from the addon,
  build the `options` and the list from the same source, or use a `StringAttribute`.

- Save each change. The builder has no "Save" button for the window.
- Show an error when `save` returns `ok: false` or when the addon fails. The designer cannot see the
  console of the iframe.
- Use the shared theme (`@coworkers/cw-utils`), so the window looks like the rest of the inspector.
- Fonts, scripts and styles must come from the bundle: the CSP allows `'self'` only. Images can also
  be `data:` URLs.
- After you change the window, increase `ADDON_VERSION`. The builder loads the page by version.

## Add a window to a module

The same steps for a new module or for an existing one, for example `exchange_rate`:

1. On the module: `config_ui = addon_profile() is AddonProfile.FULL`, as in `greeting_picker.py`.
   Keep `input_attributes`.
2. `frontend/src/moduleConfig/<Name>Config.tsx`: the window. Read the current values from
   `init.attributes`, save with `saveAttributes`, load data with `requestAddon` and a zod schema.
3. `frontend/src/moduleConfig/main.tsx`: one entry in `CONFIG_WINDOWS`, keyed by the module `name`.
4. `server/api/module_config.py`: the routes the window calls, under
   `/api/module-config/<module name>/`.
5. Tests: `unit_tests/test_module_config.py` for `config_ui` and the routes,
   `frontend/tests/moduleConfig.test.tsx` for the window. Its `connectBuilder()` plays the builder.

## Run it locally

`make frontend-build`, run the backend in the `full` profile and synchronize the addon. In the
builder, add the **Greeting Picker** node and select it.

## Tests

- `unit_tests/test_module_config.py`: `config_ui` per profile, the window API, the module.
- `frontend/tests/moduleConfig.test.tsx`: the window with a mocked `hostBridge`, and the relative
  asset paths of the built page.

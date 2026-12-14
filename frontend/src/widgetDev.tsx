import { WidgetDevHost } from '@coworkers/cw-addons-widget-sdk/dev'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { widgetRegistry } from './widgets/registry'

// Standalone development entry point for the widgets (`pnpm dev`, then open
// /widget.html), NOT used by the platform. `WidgetDevHost` mounts the widget
// into a Shadow Root like the chat window does. Its requests go to the local
// backend through the Vite proxy, and its inspector logs every request,
// event and close. `widget` picks the integration from the registry; every
// other parameter becomes one of its attributes:
// /widget.html?widget=show_order&order_id=order-777&locale=cs
const params = new URLSearchParams(window.location.search)
const integrationName = params.get('widget') ?? 'show_order'
const attributes = Object.fromEntries([...params].filter(([name]) => name !== 'widget' && name !== 'locale'))
const DEFAULT_ATTRIBUTES: Record<string, Record<string, string>> = { show_order: { order_id: 'order-12345' } }
const root = document.getElementById('root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      <WidgetDevHost
        registry={widgetRegistry}
        integrationName={integrationName}
        attributes={{ ...DEFAULT_ATTRIBUTES[integrationName], ...attributes }}
        locale={params.get('locale') ?? 'en'}
        requestMode={{ kind: 'live' }}
      />
    </StrictMode>,
  )
}

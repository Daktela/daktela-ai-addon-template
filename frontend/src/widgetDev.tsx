import { WidgetDevHost } from '@coworkers/cw-addons-widget-sdk/dev'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { widgetRegistry } from './widgets/registry'

// Standalone development entry point for the widgets (`pnpm dev`, then open
// /widget.html), NOT used by the platform. `WidgetDevHost` mounts the widget
// into a Shadow Root like the chat window does. Its requests go to the local
// backend through the Vite proxy, and its inspector logs every request,
// event and close. Change the order or the locale in the URL:
// /widget.html?order_id=order-777&locale=cs
const params = new URLSearchParams(window.location.search)
const root = document.getElementById('root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      <WidgetDevHost
        registry={widgetRegistry}
        integrationName="show_order"
        attributes={{ order_id: params.get('order_id') ?? 'order-12345' }}
        locale={params.get('locale') ?? 'en'}
        requestMode={{ kind: 'live' }}
      />
    </StrictMode>,
  )
}

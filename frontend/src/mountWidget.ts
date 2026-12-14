import { createMountWidget } from '@coworkers/cw-addons-widget-sdk/react'

import { widgetRegistry } from './widgets/registry'

// The entry point the chat window calls to render a widget.
//
// The chat window loads `dist/addonBundle.js`, checks `protocolVersion`, then
// calls `mountWidget(element, props)` with the name of the integration the
// agent called. The SDK finds the component for that name in the registry,
// gives it the host functions (`request`, `sendEvent`, `close`, ...) and
// returns the handle the chat window uses to update and unmount it.
export { protocolVersion } from '@coworkers/cw-addons-widget-sdk'
export const mountWidget = createMountWidget(widgetRegistry)

import { createWidgetRegistry, defineWidget } from '@coworkers/cw-addons-widget-sdk/react'

import { parseOrderWidgetAttributes } from './order'
import { OrderWidget } from './OrderWidget'

// One entry per widget integration. `integrationName` is the `name` of the
// `WidgetIntegration` in server/integrations/catalog/ - the two must match.
export const widgetRegistry = createWidgetRegistry([
  defineWidget({
    integrationName: 'show_order',
    component: OrderWidget,
    parseAttributes: parseOrderWidgetAttributes,
  }),
])

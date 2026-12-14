import {
  type WidgetRequest,
  WidgetRequestError,
  type WidgetRequestFunction,
} from '@coworkers/cw-addons-widget-sdk'
import type { z } from 'zod'

// The chat window throws on an addon error, but the SDK's WidgetDevHost
// (widget.html) returns the error as a response. Treat both the same way, and
// check the JSON before the widget trusts it.
export const requestData = async <T>(
  request: WidgetRequestFunction,
  call: WidgetRequest,
  schema: z.ZodType<T>,
): Promise<T> => {
  const response = await request(call)
  if (response.status >= 400) {
    throw new WidgetRequestError(`${call.method} ${call.path} failed`, 'http_error', response.status)
  }
  return schema.parse(response.data)
}

import { z } from 'zod'

// Talks to the dialog builder, which shows this page in a sandboxed iframe.
//
// The page has an opaque origin and its CSP blocks fetch, so the builder is the
// only way out. The builder sends `init` with a MessagePort; every call after
// that goes through the port and gets a `result` or an `error` back. The
// shapes follow ModuleConfigWindowCallSchema in bot-platform.

const initSchema = z.object({
  type: z.literal('init'),
  protocolVersion: z.literal(1),
  moduleName: z.string(),
  attributes: z.record(z.string(), z.unknown()),
  locale: z.string(),
  readOnly: z.boolean(),
})

export type ModuleConfigInit = Omit<z.infer<typeof initSchema>, 'type'>

const replySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('result'), id: z.number(), result: z.unknown() }),
  z.object({ type: z.literal('error'), id: z.number(), code: z.string() }),
  z.object({ type: z.literal('locale'), locale: z.string() }),
])

const saveResultSchema = z.object({ ok: z.boolean() })
const addonResponseSchema = z.object({ status: z.number(), data: z.unknown() })

type HostCall =
  | { fn: 'save'; args: { attributes: Record<string, unknown> } }
  | {
      fn: 'addonRequest'
      args: { method: 'GET' | 'POST'; path: `/api/module-config/${string}`; body?: unknown }
    }
  | { fn: 'searchContexts'; args: { search: string } }
  | { fn: 'resize'; args: { height: number } }

const pendingCalls = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (reason: unknown) => void }
>()
let lastCallId = 0
let hostPort: MessagePort | undefined
let reportedHeight = 0

export function callHost(call: HostCall): Promise<unknown> {
  if (!hostPort) return Promise.reject(new Error('not_connected'))
  lastCallId += 1
  const id = lastCallId
  hostPort.postMessage({ type: 'call', id, ...call })
  return new Promise((resolve, reject) => pendingCalls.set(id, { resolve, reject }))
}

/** Saves attributes of the node. The builder validates them against `input_attributes`. */
export const saveAttributes = async (attributes: Record<string, unknown>) =>
  saveResultSchema.parse(await callHost({ fn: 'save', args: { attributes } }))

/** Calls a `GET` route under `/api/module-config/` of the addon, through bot-platform. */
export const requestAddon = async <T>(path: `/api/module-config/${string}`, schema: z.ZodType<T>) => {
  const response = addonResponseSchema.parse(
    await callHost({ fn: 'addonRequest', args: { method: 'GET', path } }),
  )
  if (response.status !== 200) throw new Error(`status ${response.status}`)
  return schema.parse(response.data)
}

// The builder sizes the iframe to the height the page reports.
function reportHeight(): void {
  const height = document.body.scrollHeight
  if (height === reportedHeight) return
  reportedHeight = height
  void callHost({ fn: 'resize', args: { height } })
}

/** Waits for the builder's `init`. Returns a function that stops waiting. */
export function onInit(render: (init: ModuleConfigInit) => void): () => void {
  const listener = (event: MessageEvent) => {
    if (hostPort || event.source !== window.parent) return
    const parsed = initSchema.safeParse(event.data)
    const port = event.ports[0]
    if (!parsed.success || !port) return

    let init: ModuleConfigInit = {
      protocolVersion: parsed.data.protocolVersion,
      moduleName: parsed.data.moduleName,
      attributes: parsed.data.attributes,
      locale: parsed.data.locale,
      readOnly: parsed.data.readOnly,
    }
    hostPort = port
    hostPort.onmessage = (hostEvent) => {
      const reply = replySchema.safeParse(hostEvent.data)
      if (!reply.success) return
      if (reply.data.type === 'locale') {
        init = { ...init, locale: reply.data.locale }
        render(init)
        return
      }
      const pending = pendingCalls.get(reply.data.id)
      pendingCalls.delete(reply.data.id)
      if (reply.data.type === 'error') pending?.reject(new Error(reply.data.code))
      else pending?.resolve(reply.data.result)
    }
    render(init)
    new ResizeObserver(reportHeight).observe(document.body)
  }
  window.addEventListener('message', listener)
  window.parent.postMessage({ type: 'ready' }, '*')
  return () => window.removeEventListener('message', listener)
}

/** For tests: forget the connection, so the next `init` connects again. */
export function resetHostBridge(): void {
  hostPort = undefined
  reportedHeight = 0
  pendingCalls.clear()
}

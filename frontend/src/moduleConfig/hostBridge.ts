// Talks to the dialog builder, which shows this page in a sandboxed iframe.
//
// The page has an opaque origin and its CSP blocks fetch, so the builder is the
// only way out. The builder sends `init` with a MessagePort; every call after
// that goes through the port and gets a `result` or an `error` back.

export type ModuleConfigInit = {
  protocolVersion: 1
  moduleName: string
  attributes: Record<string, unknown>
  locale: string
  readOnly: boolean
}

export type AddonResponse<T> = { status: number; data: T }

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

export function callHost<T>(call: HostCall): Promise<T> {
  if (!hostPort) return Promise.reject(new Error('not_connected'))
  lastCallId += 1
  const id = lastCallId
  hostPort.postMessage({ type: 'call', id, ...call })
  return new Promise<T>((resolve, reject) =>
    pendingCalls.set(id, { resolve: (value) => resolve(value as T), reject }),
  )
}

/** Saves attributes of the node. The builder validates them against `input_attributes`. */
export const saveAttributes = (attributes: Record<string, unknown>) =>
  callHost<{ ok: boolean }>({ fn: 'save', args: { attributes } })

/** Calls the addon's `/api/module-config/*` routes through bot-platform. */
export const requestAddon = <T>(path: `/api/module-config/${string}`) =>
  callHost<AddonResponse<T>>({ fn: 'addonRequest', args: { method: 'GET', path } })

function settleCall(event: MessageEvent): void {
  const pending = pendingCalls.get(event.data.id)
  if (!pending) return
  pendingCalls.delete(event.data.id)
  if (event.data.type === 'error') pending.reject(new Error(event.data.code))
  else pending.resolve(event.data.result)
}

// The builder sizes the iframe to the height the page reports.
function reportHeight(): void {
  const height = document.body.scrollHeight
  if (height === reportedHeight) return
  reportedHeight = height
  void callHost({ fn: 'resize', args: { height } })
}

export function onInit(render: (init: ModuleConfigInit) => void): void {
  window.addEventListener('message', (event) => {
    if (hostPort || event.source !== window.parent || event.data?.type !== 'init') return
    let init: ModuleConfigInit = event.data
    hostPort = event.ports[0]
    hostPort.onmessage = (hostEvent) => {
      if (hostEvent.data.type === 'locale') {
        init = { ...init, locale: hostEvent.data.locale }
        render(init)
        return
      }
      settleCall(hostEvent)
    }
    render(init)
    new ResizeObserver(reportHeight).observe(document.body)
  })
  window.parent.postMessage({ type: 'ready' }, '*')
}

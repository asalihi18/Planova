/** Kleiner fetch-Wrapper: JSON hin und her, verständliche Fehler. */

export class ApiError extends Error {
  status: number
  /** Feldfehler aus FastAPI (422), z. B. { title: "…" } */
  fields: Record<string, string>

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

const BASE = '/api'

type Query = Record<string, string | number | boolean | null | undefined | string[]>

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v))
    else params.append(key, String(value))
  }
  const qs = params.toString()
  return `${BASE}${path}${qs ? `?${qs}` : ''}`
}

async function parseError(res: Response): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    /* kein JSON */
  }
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return new ApiError(res.status, detail)
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {}
    for (const d of detail as { loc?: (string | number)[]; msg?: string }[]) {
      const field = d.loc?.filter((p) => p !== 'body').join('.') || '_'
      fields[field] = (d.msg ?? 'Ungültig').replace(/^Value error, /, '')
    }
    return new ApiError(res.status, 'Bitte Eingaben prüfen', fields)
  }
  if (res.status >= 500 || res.status === 0) return new ApiError(res.status, 'Server nicht erreichbar')
  return new ApiError(res.status, `Fehler ${res.status}`)
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options: { body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, 'Server nicht erreichbar')
  }
  if (!res.ok) throw await parseError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

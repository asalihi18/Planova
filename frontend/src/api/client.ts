/** Kleiner fetch-Wrapper: JSON hin und her, Login-Token, verständliche Fehler. */
import { supabase } from '../lib/supabase'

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

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
interface Options { body?: unknown; query?: Query; signal?: AbortSignal }

async function request(method: Method, path: string, options: Options): Promise<Response> {
  // getSession() erneuert ein abgelaufenes Token automatisch
  const { data } = await supabase.auth.getSession()
  const headers: Record<string, string> = {}
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`
  const { body } = options
  const file = body instanceof Blob
  if (body !== undefined) headers['Content-Type'] = file ? body.type : 'application/json'

  let res: Response
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: file || body === undefined ? body : JSON.stringify(body),
      signal: options.signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, 'Server nicht erreichbar')
  }
  if (res.status === 401 && data.session) {
    // Token wird vom Server nicht mehr akzeptiert → abmelden, Login-Seite erscheint
    await supabase.auth.signOut({ scope: 'local' })
  }
  if (!res.ok) throw await parseError(res)
  return res
}

export async function api<T>(method: Method, path: string, options: Options = {}): Promise<T> {
  const res = await request(method, path, options)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Datei laden, z. B. ein Bild. <img src> ginge nicht, weil das Login-Token mitmuss. */
export async function load(path: string, signal?: AbortSignal): Promise<Blob> {
  return (await request('GET', path, { signal })).blob()
}

/** Datei laden und im Browser speichern. Ein einfacher Link ginge nicht, weil das Login-Token mitmuss. */
export async function download(path: string, query: Query, filename: string): Promise<void> {
  const url = URL.createObjectURL(await (await request('GET', path, { query })).blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)      // Safari braucht die Adresse noch kurz
}

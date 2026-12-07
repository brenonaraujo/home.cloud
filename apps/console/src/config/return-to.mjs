import { PATHS } from './console-paths.mjs'

const FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\\]/
const AUTH_ROUTE = /^\/auth(\/|$)/i

/**
 * Destino depois do login: só caminho interno, nunca as rotas /auth.
 * A mesma regra vale na ida ao provedor e na volta. O recusado vira "/".
 */
export function safeReturnTo(value, origin = globalThis.location?.origin) {
  if (typeof value !== 'string' || !value.startsWith('/') || FORBIDDEN.test(value)) return PATHS.overview
  try {
    const url = new URL(value, origin)
    const path = decodeURIComponent(url.pathname)
    if (url.origin !== origin || url.pathname.startsWith('//')) return PATHS.overview
    if (path.startsWith('//') || AUTH_ROUTE.test(path)) return PATHS.overview
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return PATHS.overview
  }
}

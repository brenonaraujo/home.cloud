/**
 * Login e control plane da instalação, lidos só do build (import.meta.env).
 * Nenhuma das quatro variáveis definida: valem os valores de console.brenon.cloud.
 * Conjunto incompleto ou valor malformado: `ok: false`, e o login fica `unconfigured`.
 * Variável vazia conta como ausente.
 */
export const LOGIN_DEFAULTS = Object.freeze({
  issuer: 'https://auth.brenon.cloud/application/o/console/',
  clientId: 'console',
  liveHost: 'console.brenon.cloud',
  controlUrl: 'https://control.brenon.cloud'
})

export const LOGIN_VARS = Object.freeze({
  issuer: 'VITE_OIDC_ISSUER',
  clientId: 'VITE_OIDC_CLIENT_ID',
  liveHost: 'VITE_OIDC_LIVE_HOST',
  controlUrl: 'VITE_CONTROL_URL'
})

const UNCONFIGURED = Object.freeze({ ok: false, issuer: '', clientId: '', liveHost: '', controlUrl: '' })
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const HOSTNAME = new RegExp(`^(?=.{1,253}$)${LABEL}(?:\\.${LABEL})*$`)
const CLIENT_ID = /^[A-Za-z0-9._-]{1,128}$/

/** https, com host, sem usuário, query nem fragmento. */
function httpsUrl(raw) {
  if (/[\s\\]/.test(raw)) return null
  try {
    const url = new URL(raw)
    const clean = url.protocol === 'https:' && url.hostname && !url.username && !url.password
    return clean && !url.search && !url.hash && !raw.includes('?') && !raw.includes('#') ? url : null
  } catch {
    return null
  }
}

const CHECKS = {
  issuer: (raw) => Boolean(httpsUrl(raw)),
  clientId: (raw) => CLIENT_ID.test(raw),
  liveHost: (raw) => HOSTNAME.test(raw),
  controlUrl: (raw) => httpsUrl(raw)?.origin === raw
}

const given = (value) => (value === undefined || value === null || value === '' ? null : value)

export function resolveLoginEnv(env = {}) {
  const values = {}
  for (const [key, name] of Object.entries(LOGIN_VARS)) values[key] = given(env?.[name])
  const defined = Object.values(values).filter((value) => value !== null)
  if (!defined.length) return { ok: true, ...LOGIN_DEFAULTS }
  if (defined.length < Object.keys(LOGIN_VARS).length) return UNCONFIGURED
  const valid = Object.entries(values).every(([key, value]) => typeof value === 'string' && CHECKS[key](value))
  return valid ? { ok: true, ...values } : UNCONFIGURED
}

/** `VITE_OIDC_LIVE`: '1' live, '0' preview, ausente ou vazio deixa o host decidir; outro valor é malformado. */
export function loginModeVar(env = {}) {
  const value = given(env?.VITE_OIDC_LIVE)
  if (value === null) return 'host'
  if (value === '1') return 'live'
  return value === '0' ? 'preview' : 'invalid'
}

export const LOGIN = Object.freeze(resolveLoginEnv(import.meta.env || {}))

import { SITE_HOME } from './console-paths.mjs'
import { LOGIN, LOGIN_DEFAULTS, loginModeVar, resolveLoginEnv } from './login-env.mjs'

export const AUTH_ISSUER = LOGIN.issuer
export const AUTH_CLIENT_ID = LOGIN.clientId
export const SITE_CLIENT_ID = 'brenon-cloud'
export const AUTH_CALLBACK_PATH = '/auth/callback'
export const AUTH_CONTINUE_PATH = '/auth/continue'
export const LIVE_HOSTNAME = LOGIN.liveHost
export { SITE_HOME }

/** O fluxo de cadastro é do provedor do lab: outra instalação fica sem ele. */
export const enrollmentFlow = (issuer = AUTH_ISSUER) =>
  issuer === LOGIN_DEFAULTS.issuer ? 'https://auth.brenon.cloud/if/flow/bankdefi-enrollment-flow/' : ''
export const ENROLLMENT_FLOW = enrollmentFlow()

export const PROVIDER_TIMEOUT_SECONDS = 10
export const PROVIDER_TIMEOUT_MS = PROVIDER_TIMEOUT_SECONDS * 1000

const FAILURES = new Set(['login_new', 'interrupted', 'session', 'elsewhere'])

/**
 * `live`: login real. `preview`: sessão fixture, só com VITE_OIDC_LIVE=0.
 * `unconfigured`: sem a variável e fora do host live, ou configuração de login
 * incompleta ou malformada (login-env.mjs); nenhuma rota abre.
 */
export function authMode(env = import.meta.env || {}, hostname = liveHostname()) {
  const login = resolveLoginEnv(env)
  const mode = loginModeVar(env)
  if (!login.ok || mode === 'invalid') return 'unconfigured'
  if (mode !== 'host') return mode
  return hostname === login.liveHost ? 'live' : 'unconfigured'
}

export const isLiveOidc = (...args) => authMode(...args) === 'live'

/** Sessão de quem não passa pelo provedor: a fixture no preview, nenhuma fora dele. */
export const offlineUser = (mode = authMode()) => (mode === 'preview' ? PREVIEW_USER : null)

function liveHostname() {
  if (typeof window === 'undefined') return ''
  return window.location.hostname
}

export function authRedirectUri() {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}${AUTH_CALLBACK_PATH}`
}

export function postLogoutRedirectUri() {
  return SITE_HOME
}

export function enrollmentContinueUri() {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}${AUTH_CONTINUE_PATH}`
}

export function identityFailureKind(value) {
  const key = String(value || '').trim()
  if (FAILURES.has(key)) return key
  return 'login_new'
}

export function oidcSettings() {
  return {
    authority: AUTH_ISSUER,
    client_id: AUTH_CLIENT_ID,
    redirect_uri: authRedirectUri(),
    post_logout_redirect_uri: postLogoutRedirectUri(),
    response_type: 'code',
    scope: 'openid profile email all_groups',
    loadUserInfo: true,
    requestTimeoutInSeconds: PROVIDER_TIMEOUT_SECONDS,
    automaticSilentRenew: false
  }
}

export const PREVIEW_USER = {
  access_token: 'preview',
  id_token: 'preview',
  expired: false,
  profile: {
    name: 'Preview Operator',
    preferred_username: 'preview',
    email: 'preview@local',
    groups: ['plan-free']
  }
}

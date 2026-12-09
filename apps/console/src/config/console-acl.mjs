/**
 * ACL + shape for the member console catalog.
 * Live source: GET <CONTROL_URL>/api/v1/catalog (login-env.mjs)
 * Fallback: src/config/console-registry.js
 *
 * groups: ['*'] = any signed-in account. Otherwise overlap with the
 * session's Authentik groups (all_groups / groups claim).
 * Control is never '*': staff group only, never a paid plan.
 */
import { LOGIN } from './login-env.mjs'
import { safeLink } from './safe-link.mjs'

/** Vazio quando a configuração do build é inválida (login `unconfigured`). */
export const CONTROL_URL = LOGIN.controlUrl
export const CONTROL_HOST = CONTROL_URL ? new URL(CONTROL_URL).hostname : ''

export function isControlService(svc) {
  const id = String(svc?.id || '').toLowerCase()
  if (id === 'control') return true
  const raw = String(svc?.url || svc?.launchUrl || '')
  if (!CONTROL_HOST) return false
  try {
    return new URL(raw).hostname.toLowerCase() === CONTROL_HOST
  } catch {
    return false
  }
}

function localized(value, fallback) {
  if (!value || typeof value !== 'object') return { en: fallback, pt: fallback }
  return { en: value.en || fallback, pt: value.pt || value.en || fallback }
}

function catalogGroups(raw) {
  const groups = Array.isArray(raw.groups) ? raw.groups : raw.consoleGroups
  return Array.isArray(groups) ? groups.map((g) => String(g)).filter(Boolean) : []
}

/** A row whose launch link is refused is dropped; refused docs/status links become ''. */
export function normalizeCatalogService(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = String(raw.id || '').trim()
  if (!id) return null
  const url = safeLink(raw.url || raw.launchUrl)
  if (!url) return null
  const name = raw.name || id
  return {
    id,
    title: localized(raw.title, name),
    description: localized(raw.description, ''),
    url,
    docsUrl: safeLink(raw.docsUrl),
    statusUrl: safeLink(raw.statusUrl),
    groups: catalogGroups(raw),
    icon: raw.icon || 'cube',
    color: raw.color || 'blue',
    kind: raw.kind || raw.category || ''
  }
}

export function visibleForGroups(services, userGroups) {
  const have = new Set((userGroups || []).map((g) => String(g).toLowerCase()))
  return (services || []).filter((svc) => {
    const groups = svc.groups || []
    if (isControlService(svc)) {
      const explicit = groups.filter((g) => g !== '*')
      if (!explicit.length) return false
      return explicit.some((g) => have.has(String(g).toLowerCase()))
    }
    if (groups.includes('*')) return true
    return groups.some((g) => have.has(String(g).toLowerCase()))
  })
}

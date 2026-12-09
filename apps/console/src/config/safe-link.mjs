/**
 * The one rule for an external link: a parseable absolute URL with https.
 * Returns the trimmed value when it passes, '' otherwise, so a refused
 * value never becomes an href or an iframe src.
 */
export function safeLink(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  try {
    return new URL(text).protocol === 'https:' ? text : ''
  } catch {
    return ''
  }
}

const bareHost = (host) => String(host || '').toLowerCase().replace(/\.$/, '')

/**
 * safeLink for the agent panel, which also refuses a URL on the console's own
 * hostname (any scheme or port), so the panel never frames or links the console.
 * The console hostname is read at call time; tests pass it in.
 */
export function panelLink(value, consoleHost = globalThis.location?.hostname) {
  const link = safeLink(value)
  if (!link || !consoleHost) return link
  return bareHost(new URL(link).hostname) === bareHost(consoleHost) ? '' : link
}

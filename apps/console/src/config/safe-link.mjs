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

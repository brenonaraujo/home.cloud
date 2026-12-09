const SUFFIX = '.brenon.cloud'
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** Endereço https de um site *.brenon.cloud, ou null se o host não for um nome puro desse domínio. */
export function siteUrl(hostname) {
  if (typeof hostname !== 'string') return null
  const host = hostname.toLowerCase()
  if (!host.endsWith(SUFFIX)) return null
  const labels = host.slice(0, -SUFFIX.length).split('.')
  if (!labels.every((label) => LABEL.test(label))) return null
  let url
  try {
    url = new URL(`https://${host}`)
  } catch {
    return null
  }
  const clean = !url.username && !url.password && !url.port && url.pathname === '/' && !url.search && !url.hash
  if (!clean || url.hostname !== host || url.origin !== `https://${host}`) return null
  return url.href
}

/** O destino vem só da resposta da API. */
export function siteDestination(response) {
  return siteUrl(response?.hostname)
}

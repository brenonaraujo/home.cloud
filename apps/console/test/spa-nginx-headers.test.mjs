// Liga o dock (hermesTuiUrl) aos cabeçalhos que o nginx do console serve.
// O teste de browser roda em `vite preview`; este lê a configuração do nginx.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hermesTuiUrl } from '../src/api/hermesApi.js'

const nginxDir = new URL('../../../platform/spa-nginx/nginx/', import.meta.url)
const defaultConf = readFileSync(new URL('default.conf', nginxDir), 'utf8')
const snippet = readFileSync(new URL('security-headers.conf', nginxDir), 'utf8')
const SNIPPET_INCLUDE = 'include /etc/nginx/snippets/security-headers.conf;'

function headerValue(name) {
  const re = new RegExp(`^add_header ${name} "([^"]*)" always;$`, 'm')
  const m = snippet.match(re)
  assert.ok(m, `missing add_header ${name}`)
  return m[1]
}

function directives(policy) {
  return Object.fromEntries(
    policy.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
      const [k, ...v] = d.split(/\s+/)
      return [k, v]
    })
  )
}

// Casa uma origem com uma fonte CSP do tipo `https://*.dominio` ou `https://host`.
function sourceMatches(source, origin) {
  const url = new URL(origin)
  const m = source.match(/^(https?):\/\/(\*\.)?([^/:]+)$/)
  if (!m) return false
  if (`${m[1]}:` !== url.protocol) return false
  if (m[2]) return url.hostname.endsWith(`.${m[3]}`)
  return url.hostname === m[3]
}

describe('spa-nginx security headers', () => {
  it('repeats the snippet in the server and in every location with add_header', () => {
    const blocks = defaultConf.split(/\n\s*location\s+/).slice(1)
    assert.ok(blocks.length >= 3)
    for (const block of blocks) {
      const body = block.slice(0, block.indexOf('\n    }'))
      if (/add_header|try_files/.test(body)) {
        assert.ok(body.includes(SNIPPET_INCLUDE), `location ${body.split('\n')[0]} lacks the snippet`)
      }
    }
    const serverLevel = defaultConf.split(/\n\s*location\s+/)[0]
    assert.ok(serverLevel.includes(SNIPPET_INCLUDE))
  })

  it('sends nosniff, referrer policy and HSTS without preload or subdomains', () => {
    assert.equal(headerValue('X-Content-Type-Options'), 'nosniff')
    assert.equal(headerValue('Referrer-Policy'), 'strict-origin-when-cross-origin')
    const hsts = headerValue('Strict-Transport-Security')
    assert.match(hsts, /^max-age=\d+$/)
  })

  it('enforces only frame-ancestors; the rest is report-only without an endpoint', () => {
    assert.equal(headerValue('Content-Security-Policy'), "frame-ancestors 'self'")
    const ro = headerValue('Content-Security-Policy-Report-Only')
    assert.doesNotMatch(ro, /report-uri|report-to/)
  })

  it('lets the dock iframe origin through frame-src', () => {
    const ro = directives(headerValue('Content-Security-Policy-Report-Only'))
    const frameSrc = ro['frame-src']
    assert.ok(frameSrc, 'frame-src missing')
    const origin = new URL(hermesTuiUrl({ hostname: 'agent-x.brenon.cloud' })).origin
    assert.ok(frameSrc.some((s) => sourceMatches(s, origin)), `${origin} not in frame-src ${frameSrc.join(' ')}`)
    assert.ok(!frameSrc.some((s) => sourceMatches(s, 'https://evil.example')))
  })

  it('keeps index.html revalidated and assets immutable', () => {
    assert.match(defaultConf, /location = \/index\.html \{[^}]*add_header Cache-Control "no-cache";/)
    assert.match(defaultConf, /location \/assets\/ \{[^}]*add_header Cache-Control "public, immutable";/)
  })
})

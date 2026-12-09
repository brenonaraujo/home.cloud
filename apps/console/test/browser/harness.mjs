// Build de produção com login ativo, Chrome instalado e rede toda mockada.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { buildEnv, LAB } from './instance.mjs'
import { mockNetwork } from './network.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))

// *.localhost é contexto seguro (o PKCE precisa) e não cai no filtro de host local do analytics.
const HOST = 'console.localhost'
const isolated = (host) => `MAP ${host} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`

// `live: null` é o build de release: sem VITE_OIDC_LIVE, o host decide.
// Sem `instance` é o build do lab: nenhuma variável de login.
async function buildApp(live, instance) {
  const outDir = await mkdtemp(join(tmpdir(), 'console-browser-'))
  if (live === null) delete process.env.VITE_OIDC_LIVE
  else process.env.VITE_OIDC_LIVE = live ? '1' : '0'
  for (const [name, value] of Object.entries(buildEnv(instance || {}))) {
    if (instance) process.env[name] = value
    else delete process.env[name]
  }
  process.env.VITE_ANALYTICS_URL = 'https://analytics.test'
  process.env.VITE_ANALYTICS_WEBSITE_ID = 'test-site'
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } })
  return outDir
}

/** Fora de *.localhost o Chrome precisa ser avisado de que a origem de teste vale como segura (PKCE). */
function chromeArgs(host, origin) {
  const args = [`--host-resolver-rules=${isolated(host)}`]
  if (!host.endsWith('.localhost')) args.push(`--unsafely-treat-insecure-origin-as-secure=${origin}`)
  return args
}

export async function startApp({ live = true, host = HOST, instance = null } = {}) {
  const outDir = await buildApp(live, instance)
  const server = await preview({ root, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: 4190, allowedHosts: [host] } })
  const origin = `http://${host}:${server.httpServer.address().port}`
  async function stop(browser) {
    await browser?.close()
    server.httpServer.closeAllConnections()
    await new Promise((resolve) => server.httpServer.close(resolve))
    await rm(outDir, { recursive: true, force: true })
  }
  try {
    const browser = await chromium.launch({ channel: 'chrome', args: chromeArgs(host, origin) })
    return { origin, browser, instance: instance || LAB, stop: () => stop(browser) }
  } catch (err) {
    await stop()
    throw err
  }
}

/** Abre uma página isolada, roda o caso e falha se a rede saiu do previsto. */
export async function withPage(app, options, run) {
  const { network = {}, session = null, ...contextOptions } = options
  const context = await app.browser.newContext({
    locale: 'en-US', viewport: { width: 375, height: 812 }, serviceWorkers: 'block', ...contextOptions
  })
  const net = await mockNetwork(context, app.origin, network, app.instance)
  const logs = []
  if (session) await context.addInitScript(seedSession, { origin: app.origin, ...session })
  const page = await context.newPage()
  page.on('console', (message) => logs.push(message.text()))
  page.on('pageerror', (err) => logs.push(`pageerror: ${err.message}`))
  page.setDefaultTimeout(5000)
  try {
    await run(page, net, logs)
    assert.deepEqual(net.unexpected, [], 'requisição não prevista')
    assert.deepEqual(logs.filter((line) => line.startsWith('pageerror')), [])
  } finally {
    await context.close()
  }
}

// Uma vez por aba: recarregar depois de sair não pode devolver a sessão.
function seedSession({ origin, key, value }) {
  if (location.origin !== origin || sessionStorage.getItem('test-seeded')) return
  sessionStorage.setItem('test-seeded', '1')
  sessionStorage.setItem(key, value)
}

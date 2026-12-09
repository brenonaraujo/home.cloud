// Build de outra instalação: issuer, client, host live e control por variável de build (#100).
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { OTHER } from './instance.mjs'
import { ENTRY, fakeSession, goToProvider, SIGNED_IN } from './network.mjs'

const NOT_CONFIGURED = 'Sign-in is not configured for this address.'
const PRO = fakeSession({ profile: { sub: 'fake-user', email: 'member@example.test', groups: ['plan-pro'] } }, OTHER)
// A rede mockada só conhece o provedor e o control de OTHER: um pedido a
// auth.brenon.cloud ou control.brenon.cloud cai em `unexpected` e o withPage falha.

describe('outra instalação no próprio host live, sem VITE_OIDC_LIVE', () => {
  let app
  before(async () => { app = await startApp({ live: null, host: OTHER.liveHost, instance: OTHER }) })
  after(() => app?.stop())

  test('o login vai ao issuer configurado com o client configurado', () =>
    withPage(app, { network: { allow: ENTRY } }, async (page, net) => {
      await goToProvider(page, `${app.origin}/account`, OTHER)
      assert.deepEqual(net.calls, ['discovery', 'authorize'])
      const sent = net.authorizeUrls.at(-1)
      assert.equal(sent.origin, 'https://id.example.test')
      assert.equal(sent.searchParams.get('client_id'), 'casa-console')
      assert.equal(sent.searchParams.get('redirect_uri'), `${app.origin}/auth/callback`)
    }))

  test('com sessão, catálogo, billing e Hermes vêm do control configurado', () =>
    withPage(app, { session: PRO, network: { allow: SIGNED_IN } }, async (page, net) => {
      for (const [path, call] of [['/', 'catalog'], ['/billing', 'billing'], ['/hermes', 'hermes']]) {
        await page.goto(`${app.origin}${path}`)
        await page.locator('#console-main').waitFor()
        await waitFor(() => net.count(call) > 0)
      }
      const hrefs = await page.locator('a[href]').evaluateAll((all) => all.map((el) => el.getAttribute('href')))
      assert.equal(hrefs.some((href) => href.includes('enrollment')), false, 'sem link de cadastro do lab')
    }))
})

describe('conjunto incompleto não herda o lab', () => {
  let app
  const partial = { ...OTHER, control: '' }
  before(async () => { app = await startApp({ live: true, host: OTHER.liveHost, instance: partial }) })
  after(() => app?.stop())

  test('mesmo com VITE_OIDC_LIVE=1, o login fica não configurado', () =>
    withPage(app, { network: {} }, async (page, net) => {
      await page.goto(`${app.origin}/account`)
      await page.getByText(NOT_CONFIGURED).waitFor()
      assert.equal(await page.locator('#console-main').count(), 0, 'nenhum conteúdo de conta')
      assert.equal(await page.getByRole('button').count(), 0, 'nenhum botão de login')
      assert.deepEqual(net.calls, [])
    }))
})

async function waitFor(check, ms = 5000) {
  const until = Date.now() + ms
  while (!check()) {
    if (Date.now() > until) throw new Error('timeout')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

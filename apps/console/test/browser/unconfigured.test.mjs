// Build de release: sem VITE_OIDC_LIVE, só console.brenon.cloud faz login.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { ENTRY, goToProvider } from './network.mjs'

const NOT_CONFIGURED = 'Sign-in is not configured for this address.'

describe('host sem configuração', () => {
  let app
  before(async () => { app = await startApp({ live: null }) })
  after(() => app?.stop())

  for (const path of ['/account', '/auth/callback?code=x&state=y']) {
    test(`${path}: mostra que o login não está configurado e não abre o console`, () =>
      withPage(app, { network: {} }, async (page, net) => {
        await page.goto(`${app.origin}${path}`)
        await page.getByText(NOT_CONFIGURED).waitFor()
        assert.equal(await page.locator('#console-main').count(), 0, 'nenhum conteúdo de conta')
        assert.equal(await page.getByRole('button').count(), 0, 'nenhum botão de login')
        assert.equal(await page.locator('.animate-spin').count(), 0)
        assert.equal(net.count('discovery'), 0)
        assert.equal(net.count('authorize'), 0)
      }))
  }
})

describe('console.brenon.cloud sem a variável', () => {
  let app
  before(async () => { app = await startApp({ live: null, host: 'console.brenon.cloud' }) })
  after(() => app?.stop())

  test('continua no modo live e vai ao provedor', () =>
    withPage(app, { network: { allow: ENTRY } }, async (page, net) => {
      await goToProvider(page, `${app.origin}/account`)
      assert.equal(net.count('discovery'), 1)
      assert.equal(net.count('authorize'), 1)
      const sent = net.authorizeUrls.at(-1).searchParams
      assert.equal(sent.get('client_id'), 'console')
      assert.equal(sent.get('redirect_uri'), `${app.origin}/auth/callback`)
    }))
})

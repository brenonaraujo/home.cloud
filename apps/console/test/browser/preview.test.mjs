import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp({ live: false }) })
after(() => app?.stop())

test('modo preview abre o console sem login', () =>
  withPage(app, { network: { allow: SIGNED_IN } }, async (page, net) => {
    await page.goto(`${app.origin}/services?x=1#y`)
    await page.locator('#console-main').waitFor()
    assert.equal(page.url(), `${app.origin}/services?x=1#y`)
    assert.equal(net.count('discovery'), 0)
  }))

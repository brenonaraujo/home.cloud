// Recarga depois de falha, provedor que devolve na hora, /auth/continue e contagem de visitas.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, callbackUrl, ENTRY, goToProvider, returnToOf, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALL = [...ENTRY, ...CALLBACK, ...SIGNED_IN]
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })
const visits = (logs) => logs.filter((line) => line.startsWith('visit '))

test('recarregar depois da falha faz uma tentativa por recarga', () =>
  withPage(app, { network: { allow: ENTRY, discovery: () => 'abort' } }, async (page, net) => {
    await page.goto(`${app.origin}/services`)
    for (const attempts of [1, 2, 3]) {
      await retry(page).waitFor()
      await page.waitForTimeout(500)
      assert.equal(net.count('discovery'), attempts)
      await page.reload()
    }
    await retry(page).waitFor()
    assert.equal(net.count('authorize'), 0)
  }))

test('provedor que devolve falha na hora: uma ida por abertura, recarga ou clique', () =>
  withPage(app, { network: { allow: ENTRY } }, async (page, net) => {
    net.replies.authorize = () => ({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(callbackUrl(net, { error: 'login_required' }))})</script>`
    })
    const settled = async (trips) => {
      await page.waitForURL(`${app.origin}/`, { waitUntil: 'commit' })
      await page.getByText('Sign-in was not completed.').waitFor()
      await page.waitForTimeout(500)
      assert.equal(net.count('authorize'), trips)
    }
    await page.goto(`${app.origin}/services`, { waitUntil: 'commit' })
    await settled(1)
    await page.reload({ waitUntil: 'commit' })
    await settled(2)
    await retry(page).click()
    while (net.count('authorize') < 3) await page.waitForTimeout(20)
    await settled(3)
  }))

test('/auth/continue leva ao provedor e termina na visão geral', () =>
  withPage(app, { network: { allow: ALL } }, async (page, net) => {
    await goToProvider(page, `${app.origin}/auth/continue`)
    await page.goto(callbackUrl(net))
    await page.locator('#console-main').waitFor()
    assert.equal(page.url(), `${app.origin}/`)
    assert.equal(net.count('authorize'), 1)
  }))

test('/auth/continue com falha: tentar de novo leva ao provedor', () =>
  withPage(app, { network: { allow: ENTRY, discovery: () => 'abort' } }, async (page, net) => {
    await page.goto(`${app.origin}/auth/continue`)
    await retry(page).waitFor()
    net.replies.discovery = net.defaults.discovery
    await retry(page).click()
    await page.waitForURL('https://auth.brenon.cloud/**')
    assert.equal(net.count('authorize'), 1)
    assert.equal(await returnToOf(page, net), '/')
  }))

test('navegação barrada não conta visita; a rota aberta depois do login conta uma', () =>
  withPage(app, { network: { allow: ALL, discovery: () => 'abort' } }, async (page, net, logs) => {
    await page.goto(`${app.origin}/services`)
    await retry(page).waitFor()
    await page.waitForTimeout(500)
    assert.equal(net.count('analytics'), 0, 'nem o script é carregado')
    assert.deepEqual(visits(logs), [])
    net.replies.discovery = net.defaults.discovery
    await retry(page).click()
    await page.waitForURL('https://auth.brenon.cloud/**')
    await page.goto(callbackUrl(net))
    await page.locator('#console-main').waitFor()
    await page.waitForTimeout(500)
    assert.deepEqual(visits(logs), ['visit /services'])
  }))

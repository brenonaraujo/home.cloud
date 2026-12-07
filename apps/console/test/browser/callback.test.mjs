import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, ENTRY, fakeSession, json, returnToOf, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const NOT_COMPLETED = 'Sign-in was not completed.'
const SECRET = 'raw-provider-text'
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })

async function goToProvider(page, path) {
  await page.goto(`${app.origin}${path}`, { waitUntil: 'commit' })
  await page.waitForURL('https://auth.brenon.cloud/**')
}

function callbackUrl(net, params = { code: 'fake-code' }) {
  const sent = net.authorizeUrls.at(-1).searchParams
  return `${sent.get('redirect_uri')}?${new URLSearchParams({ ...params, state: sent.get('state') })}`
}

async function assertFailedAtRoot(page, net, logs) {
  await page.getByText(NOT_COMPLETED).waitFor()
  assert.equal(await retry(page).isVisible(), true)
  assert.equal(page.url(), `${app.origin}/`, 'a URL inteira vira /')
  const calls = net.calls.length
  await page.waitForTimeout(500)
  assert.equal(net.calls.length, calls, 'nenhum login sem clique')
  const seen = `${await page.content()}\n${logs.join('\n')}`
  for (const raw of [SECRET, 'fake-code', 'code=', 'state=']) assert.equal(seen.includes(raw), false, raw)
}

test('ida e volta completa: abre o destino com query e hash', () =>
  withPage(app, { network: { allow: [...ENTRY, ...CALLBACK, ...SIGNED_IN] } }, async (page, net) => {
    await goToProvider(page, '/services?x=1#y')
    assert.deepEqual(net.calls, ['discovery', 'authorize'], 'antes da sessão, só o provedor')
    await page.goto(callbackUrl(net))
    await page.locator('#console-main').waitFor()
    assert.equal(page.url(), `${app.origin}/services?x=1#y`)
    assert.equal(net.count('token'), 1)
    assert.equal(net.count('authorize'), 1)
  }))

test('destino recusado guardado na ida vira / na volta', () =>
  withPage(app, { network: { allow: [...ENTRY, ...CALLBACK, ...SIGNED_IN] } }, async (page, net) => {
    await goToProvider(page, '/services')
    await page.addInitScript(() => {
      for (const key of Object.keys(localStorage).filter((k) => k.startsWith('oidc.'))) {
        const state = JSON.parse(localStorage.getItem(key))
        state.data = { returnTo: '/.//x' }
        localStorage.setItem(key, JSON.stringify(state))
      }
    })
    await page.goto(callbackUrl(net))
    await page.locator('#console-main').waitFor()
    assert.equal(page.url(), `${app.origin}/`)
  }))

const FAILURES = {
  'callback sem state conhecido': async (page) => {
    await page.goto(`${app.origin}/auth/callback?code=fake-code&state=unknown&error_description=${SECRET}#${SECRET}`)
  },
  'provedor devolve erro': async (page, net) => {
    await goToProvider(page, '/services')
    await page.goto(callbackUrl(net, { error: 'access_denied', error_description: SECRET }))
  },
  'troca do código falha': async (page, net) => {
    net.replies.token = () => json({ error: 'invalid_grant', error_description: SECRET }, 400)
    await goToProvider(page, '/services')
    await page.goto(callbackUrl(net))
  }
}

for (const [name, arrive] of Object.entries(FAILURES)) {
  test(`${name}: mensagem fixa em /, sem novo login até o clique`, () =>
    withPage(app, { network: { allow: [...ENTRY, ...CALLBACK] } }, async (page, net, logs) => {
      await arrive(page, net)
      await assertFailedAtRoot(page, net, logs)
      const redirects = net.count('authorize')
      await retry(page).click()
      await page.waitForURL('https://auth.brenon.cloud/**')
      assert.equal(net.count('authorize'), redirects + 1)
      assert.equal(await returnToOf(page, net), '/', 'o destino depois da falha é /')
    }))
}

test('callback inválido com sessão válida mantém a sessão e abre a visão geral', () => {
  const session = fakeSession()
  return withPage(app, { network: { allow: SIGNED_IN }, session }, async (page, net) => {
    await page.goto(`${app.origin}/auth/callback?code=fake-code&state=unknown`)
    await page.locator('#console-main').waitFor()
    assert.equal(page.url(), `${app.origin}/`)
    assert.equal(await page.getByText(NOT_COMPLETED).count(), 0)
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), session.key), session.value)
    assert.equal(net.count('authorize'), 0)
  })
})

// Conclusão do login quando o provedor manda os cabeçalhos e o corpo não termina.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, callbackUrl, DISCOVERY, ENTRY, fakeSession, goToProvider, json, SIGNED_IN } from './network.mjs'
import { slowEndpoint } from './slow-provider.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })
const storedSession = (page) => page.evaluate((key) => sessionStorage.getItem(key), fakeSession().key)

/** Chega ao callback com `stalled` ('token' ou 'userinfo') preso no corpo. */
async function withStalled(stalled, options, run) {
  const slow = await slowEndpoint()
  const discovery = () => json({ ...DISCOVERY, [`${stalled}_endpoint`]: slow.url })
  const network = { allow: [...ENTRY, ...CALLBACK, ...SIGNED_IN], local: slow.url, discovery }
  try {
    await withPage(app, { network, ...options }, async (page, net) => {
      await run(page, net, slow)
    })
  } finally {
    await slow.stop()
  }
}

async function failAfterLimit(page, slow) {
  await page.getByText('Finishing sign-in…').waitFor()
  while (!slow.held.length) await page.waitForTimeout(20)
  await page.clock.runFor(10_500)
  await page.getByText('Sign-in was not completed.').waitFor()
  assert.equal(await retry(page).isVisible(), true)
  assert.equal(page.url(), `${app.origin}/`)
}

for (const stalled of ['token', 'userinfo']) {
  test(`corpo de ${stalled} travado vira falha em 10 s, e a resposta atrasada não entra`, () =>
    withStalled(stalled, {}, async (page, net, slow) => {
      await goToProvider(page, `${app.origin}/services`)
      await page.clock.install()
      await page.goto(callbackUrl(net))
      await failAfterLimit(page, slow)
      slow.release(net.defaults[stalled]().body)
      await page.waitForTimeout(500)
      assert.equal(await storedSession(page), null, 'nenhuma sessão gravada')
      assert.equal(await retry(page).isVisible(), true)
      assert.equal(page.url(), `${app.origin}/`, 'nenhuma navegação')
      assert.equal(net.count('catalog'), 0)
    }))
}

test('resposta antiga que chega durante a nova tentativa não troca nem apaga a sessão nova', () =>
  withStalled('userinfo', {}, async (page, net, slow) => {
    await goToProvider(page, `${app.origin}/services`)
    await page.clock.install()
    await page.goto(callbackUrl(net))
    await failAfterLimit(page, slow)

    // 204: o redirect da nova tentativa fica pendente e a página antiga continua viva.
    net.replies.authorize = () => ({ status: 204 })
    await retry(page).click()
    while (net.count('authorize') < 2) await page.waitForTimeout(20)
    const fresh = fakeSession({ access_token: 'fake-new' })
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), fresh)
    slow.release(net.defaults.userinfo().body)
    await page.waitForTimeout(500)
    assert.equal(await storedSession(page), fresh.value, 'a sessão nova fica como estava')
    assert.equal(page.url(), `${app.origin}/`)

    net.replies.userinfo = net.defaults.userinfo
    await page.reload()
    await page.locator('#console-main').waitFor()
  }))

test('atualização travada na volta mantém a sessão que já valia', () => {
  const session = fakeSession()
  return withStalled('token', { session }, async (page, net, slow) => {
    await page.goto(`${app.origin}/account`)
    await page.getByRole('button', { name: 'Sign in again' }).click()
    await page.waitForURL('https://auth.brenon.cloud/**')
    await page.clock.install()
    await page.goto(callbackUrl(net))
    while (!slow.held.length) await page.waitForTimeout(20)
    await page.clock.runFor(10_500)
    await page.locator('#console-main').waitFor()
    slow.release(net.defaults.token().body)
    await page.waitForTimeout(500)
    assert.equal(await storedSession(page), session.value)
  })
})

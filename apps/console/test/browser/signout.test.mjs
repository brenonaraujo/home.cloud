// Saída pedida pela pessoa: quem navega é o logout, e o site é o destino quando o provedor não responde.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, SIGN_OUT, SIGNED_IN } from './network.mjs'
import { slowEndpoint } from './slow-provider.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALLOW = [...SIGNED_IN, ...SIGN_OUT, 'discovery', 'authorize', 'checkout', 'payment']
const END_SESSION = 'https://auth.brenon.cloud/application/o/console/end-session/'
const SITE = 'https://brenon.cloud/'
const ITEM = '#console-session-menu button'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const delayed = (ms, reply) => async () => { await sleep(ms); return reply() }

const member = (network, run, path = '/account') => withPage(app, {
  network: { allow: ALLOW, ...network }, session: fakeSession(), viewport: { width: 1280, height: 800 }
}, async (page, net) => {
  await page.goto(`${app.origin}${path}`)
  await page.locator('#console-main').waitFor()
  await run(page, net)
})

async function press(page, key) {
  await page.keyboard.press('End')
  await page.keyboard.press(key)
}
const HOW = {
  mouse: (page) => page.locator(ITEM).click({ noWaitAfter: true }),
  Enter: (page) => press(page, 'Enter'),
  Espaço: (page) => press(page, 'Space')
}

async function signOut(page, how = 'mouse') {
  await page.locator('[aria-controls="console-session-menu"]').click()
  await page.locator(ITEM).waitFor()
  await HOW[how](page)
}

/** Espera sair do console e mais um pouco, para ver se outra navegação ainda começa. */
async function settle(page) {
  const deadline = Date.now() + 15_000
  while (page.url().startsWith(app.origin) && Date.now() < deadline) await sleep(20)
  await sleep(600)
}

function assertAtProvider(page, net) {
  const url = new URL(page.url())
  assert.equal(`${url.origin}${url.pathname}`, END_SESSION)
  assert.equal(url.searchParams.get('post_logout_redirect_uri'), SITE)
  assert.ok(url.searchParams.get('id_token_hint'))
  assert.equal(net.count('endSession'), 1, 'uma ida ao provedor')
  assert.equal(net.count('site'), 0, 'nenhuma outra navegação')
}

// [resposta do provedor, resposta do site], em ms
const TIMES = [[0, 0], [150, 50], [400, 100], [150, 400], [50, 400]]
const TOTAL = TIMES.length * 4

for (const how of Object.keys(HOW)) {
  test(`sair com ${how} abre a saída do provedor uma vez, em ${TOTAL} saídas`, async () => {
    const failed = []
    for (let i = 0; i < TOTAL; i += 1) {
      const [provider, site] = TIMES[i % TIMES.length]
      await member({}, async (page, net) => {
        net.replies.discovery = delayed(provider, net.defaults.discovery)
        net.replies.site = delayed(site, net.defaults.site)
        await signOut(page, how)
        await settle(page)
        assertAtProvider(page, net)
      }).catch((err) => failed.push(`${provider}/${site} ms: ${err.message}`))
    }
    assert.equal(failed.length, 0, `${failed.length} de ${TOTAL} falharam\n${failed.join('\n')}`)
  })
}

test('cliques repetidos em Sair na página da conta geram uma saída', () => member({}, async (page, net) => {
  net.replies.discovery = delayed(300, net.defaults.discovery)
  const leave = page.locator('#console-main').getByRole('button', { name: 'Sign out' })
  await leave.evaluate((el) => { for (let i = 0; i < 3; i += 1) el.click() })
  await settle(page)
  assertAtProvider(page, net)
  assert.equal(net.count('discovery'), 1)
}))

test('durante a saída a tela e a sessão guardada já estão limpas, e voltar não começa um login', () =>
  member({}, async (page, net) => {
    await page.locator('a[href="/services"]').first().click()
    await page.waitForURL('**/services')
    net.replies.discovery = delayed(1500, net.defaults.discovery)
    await signOut(page)
    await page.getByText('Signing out…').waitFor()
    assert.equal(await page.locator('#console-main').count(), 0)
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), fakeSession().key), null)
    await page.evaluate(() => history.back())
    await settle(page)
    assertAtProvider(page, net)
    assert.equal(net.count('authorize'), 0)
  }))

test('pagamento que responde depois do Sair não muda o destino', () => member({}, async (page, net) => {
  net.replies.checkout = delayed(1000, net.defaults.checkout)
  net.replies.discovery = delayed(2000, net.defaults.discovery)
  await page.getByRole('button', { name: /Upgrade/ }).first().click()
  while (!net.count('checkout')) await sleep(20)
  await signOut(page)
  await settle(page)
  assertAtProvider(page, net)
  assert.equal(net.count('payment'), 0)
}, '/billing'))

describe('provedor com problema: a pessoa chega ao site', { concurrency: true }, () => {
  const reachesSite = (network, endSessions) => member(network, async (page, net) => {
    await signOut(page)
    await settle(page)
    assert.equal(page.url(), SITE)
    assert.equal(net.count('site'), 1)
    assert.equal(net.count('endSession'), endSessions)
  })

  test('fora do ar', () => reachesSite({ discovery: () => 'abort' }, 0))
  test('com erro', () => reachesSite({ discovery: () => json({}, 503) }, 0))
  test('sem resposta', () => reachesSite({ discovery: () => 'hang' }, 0))
  test('sem resposta na página de saída', () => reachesSite({ endSession: () => 'hang' }, 1))
  test('com resposta que nunca termina', async () => {
    const slow = await slowEndpoint()
    try {
      const headers = { 'Access-Control-Allow-Origin': '*', Location: slow.url }
      await reachesSite({ discovery: () => ({ status: 307, headers }), local: slow.url }, 0)
    } finally {
      await slow.stop()
    }
  })
})

test('sessão perdida sem o Sair leva ao site, sem passar pelo provedor', () => member({}, async (page, net) => {
  await page.evaluate(() => {
    const { $pinia } = document.querySelector('#app').__vue_app__.config.globalProperties
    setTimeout(() => { $pinia._s.get('auth').user = null })
  })
  await settle(page)
  assert.equal(page.url(), SITE)
  assert.equal(net.count('discovery') + net.count('endSession'), 0)
}))

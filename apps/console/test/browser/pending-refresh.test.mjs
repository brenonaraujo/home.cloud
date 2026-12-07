// Pessoa logada pede para atualizar a sessão e a página do provedor não abre em 10 s.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, callbackUrl, fakeSession, json, SIGN_OUT, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALLOW = [...SIGNED_IN, ...SIGN_OUT, ...CALLBACK, 'authorize', 'checkout', 'payment']
const SIGNED_OUT = /^https:\/\/(brenon\.cloud\/$|auth\.brenon\.cloud\/.*end-session)/
const PROVIDER = /^https:\/\/auth\.brenon\.cloud\/.*\/authorize\//
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const delayed = (ms, reply) => async () => { await sleep(ms); return reply() }

async function until(check, what) {
  const deadline = Date.now() + 20_000
  while (!check() && Date.now() < deadline) await sleep(50)
  assert.ok(check(), what)
}

// Com navegação pendente o Playwright não alcança a página: ela mesma clica e anota o que mostra.
function script({ steps, noteAt }) {
  const click = (target) => [...document.querySelectorAll('a, button')]
    .find((el) => el.matches(target.css || '*') && el.textContent.includes(target.text || '')).click()
  for (const step of steps) setTimeout(() => click(step), step.at)
  setTimeout(() => console.log(`tela ${document.body.innerText}`), noteAt)
}

/** Clica em atualizar em 0 s e nos outros passos na hora de cada um; anota a tela aos 11 s. */
const pending = (network, steps, run) => {
  const billing = () => json({ plan: 'basic', status: 'active', customerId: 'fake' })
  const options = { network: { allow: ALLOW, billing, ...network }, session: fakeSession(), viewport: { width: 1280, height: 800 } }
  return withPage(app, options, async (page, net, logs) => {
    await page.goto(`${app.origin}/billing`)
    await page.getByRole('button', { name: 'Refresh session' }).waitFor()
    await page.evaluate(script, { steps: [{ at: 0, text: 'Refresh session' }, ...steps], noteAt: 11_000 })
    await run(page, net, () => logs.find((line) => line.startsWith('tela ')))
  })
}

const storedSession = (page) => page.evaluate((key) => sessionStorage.getItem(key), fakeSession().key)

describe('atualização de sessão pendente', { concurrency: true }, () => {
  test('o checkout em andamento conclui e leva ao pagamento', () =>
    pending({ authorize: () => 'hang', checkout: delayed(5000, () => json({ url: 'https://pay.example.test/' })) },
      [{ at: 7000, text: 'Upgrade' }],
      async (page, net, screen) => {
        await until(() => page.url() === 'https://pay.example.test/', 'abre o pagamento')
        assert.match(screen(), /Sign in again so billing can verify/, 'o aviso aparece antes')
        assert.equal(net.count('checkout'), 1)
      }))

  test('o catálogo em andamento conclui, sem aviso falso', () =>
    pending({ authorize: () => 'hang', catalog: delayed(10_700, () => json({ services: [] })) }, [],
      async (page, net, screen) => {
        await until(screen, 'a tela foi anotada')
        assert.doesNotMatch(screen(), /Live catalog unreachable/)
        assert.match(screen(), /Sign in again so billing can verify/)
      }))

  const LEAVE = {
    sair: [{ at: 11_500, css: '[aria-controls="console-session-menu"]' }, { at: 11_700, css: '#console-session-menu button' }],
    'ir ao site': [{ at: 11_500, css: 'header a[href="https://brenon.cloud/"]' }]
  }
  for (const [name, steps] of Object.entries(LEAVE)) {
    test(`${name} depois do aviso prevalece sobre a ida pendente`, () =>
      pending({ authorize: () => 'hang' }, steps, async (page, net) => {
        await until(() => SIGNED_OUT.test(page.url()), 'a ação da pessoa prevalece')
        assert.equal(net.count('authorize'), 1)
      }))
  }

  test('um segundo clique atualiza a sessão', () =>
    pending({ authorize: () => 'hang' }, [{ at: 11_500, text: 'Refresh session' }], async (page, net) => {
      await until(() => net.count('authorize') === 1, 'primeira ida')
      net.replies.authorize = net.defaults.authorize
      await until(() => PROVIDER.test(page.url()), 'o provedor abre')
      assert.equal(net.count('authorize'), 2)
      await page.goto(callbackUrl(net))
      await page.locator('#console-main').waitFor()
      assert.equal(page.url(), `${app.origin}/billing`)
    }))

  test('a página do provedor que abre atrasada segue o fluxo sem perder a sessão', () =>
    pending({}, [], async (page, net, screen) => {
      net.replies.authorize = delayed(12_000, net.defaults.authorize)
      await until(() => PROVIDER.test(page.url()), 'o provedor abre atrasado')
      assert.match(screen(), /Sign in again so billing can verify/)
      await page.goto(`${app.origin}/account`)
      await page.locator('#console-main').waitFor()
      const before = await storedSession(page)
      assert.ok(before, 'a sessão atual continua')
      await page.goto(callbackUrl(net))
      await page.locator('#console-main').waitFor()
      assert.equal(page.url(), `${app.origin}/billing`)
      assert.notEqual(await storedSession(page), before, 'a sessão foi atualizada')
      assert.equal(net.count('authorize'), 1)
    }))
})

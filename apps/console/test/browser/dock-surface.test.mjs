// Dock: o mesmo iframe sempre, uma aba por clique no link, e nada disso sem permissão.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, SIGNED_IN } from './network.mjs'
import { assertFocused, button, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const HOST = 'https://agent-test.example.test'
const DASHBOARD = `${HOST}/hermes`
const AGENT = {
  id: 'agent-1', slug: 'agent-test', hostname: 'agent-test.example.test', email: 'member@example.test', status: 'running', ready: true, plan: 'pro'
}
const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'
const panel = (page) =>page.locator('[role="dialog"][aria-label="Your agent"]')
const close = (page) => panel(page).getByRole('button', { name: 'Close' })
const fab = (page) => button(page, 'Open the agent')
const link = (page) => panel(page).locator('a')
const terminalField = (page) => page.frameLocator('iframe').getByLabel('terminal')

/** Roda `change` com as stores da página, para os estados que a tela não alcança sozinha. */
const withStores = (page, change) => page.evaluate(`(${change})(
  (id) => document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get(id))`)

async function open(page) {
  await fab(page).click()
  await assertFocused(close(page))
}

/** Guarda o elemento e conta as cargas dele a partir daqui. */
const watchFrame = (page) => page.locator('iframe').evaluate((el) => {
  window.frame = el
  window.frameLoads = 0
  el.addEventListener('load', () => { window.frameLoads += 1 })
})

test('fechar e reabrir mantém o mesmo elemento iframe, sem nova carga', () => withAgent(app, {}, async (page, { terminal }) => {
  const frame = page.locator('iframe')
  await open(page)
  await terminalField(page).waitFor()
  await page.waitForLoadState('load')
  await watchFrame(page)
  const attributes = await frame.evaluate((el) => Object.fromEntries([...el.attributes]
    .filter(({ name }) => name !== 'class' && !name.startsWith('data-v-')).map(({ name, value }) => [name, value])))
  assert.deepEqual(attributes, { src: `${HOST}/hermes/tui`, title: 'Your agent', sandbox: SANDBOX })
  const closers = [
    () => close(page).click(),
    () => page.keyboard.press('Escape'),
    () => button(page, 'Close').last().click()
  ]
  for (const shut of closers) {
    await shut()
    await page.locator('[role="dialog"][aria-hidden="true"][inert]').waitFor({ state: 'attached' })
    assert.equal(await frame.evaluate((el) => el === window.frame), true, 'fechado, o elemento é o mesmo')
    await open(page)
    assert.equal(await frame.evaluate((el) => el === window.frame), true, 'reaberto, o elemento é o mesmo')
  }
  assert.equal(await page.evaluate(() => window.frameLoads), 0)
  assert.equal(terminal.loads, 1)
}))

test('só o reinício explícito troca o iframe', () => withAgent(app, {}, async (page, { terminal }) => {
  await open(page)
  await terminalField(page).waitFor()
  await watchFrame(page)
  await withStores(page, (store) => store('hermesDock').restart())
  await page.waitForFunction(() => !window.frame.isConnected)
  await terminalField(page).waitFor()
  assert.equal(await page.locator('iframe').count(), 1)
  assert.equal(terminal.loads, 2)
}))

const OPENERS = { mouse: (el) => el.click(), teclado: (el) => el.press('Enter') }
for (const [how, act] of Object.entries(OPENERS)) {
  test(`link do painel com ${how}: uma aba só, sem acesso à página de origem`, () => withAgent(app, {}, async (page) => {
    const context = page.context()
    const tabs = []
    await context.route(DASHBOARD, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>dashboard</h1>' }))
    context.on('page', (tab) => tabs.push(tab))
    await open(page)
    const attributes = await link(page).evaluate((el) => ['href', 'target', 'rel'].map((name) => el.getAttribute(name)))
    assert.deepEqual(attributes, [DASHBOARD, '_blank', 'noopener noreferrer'])
    const before = page.url()
    const opened = context.waitForEvent('page')
    await act(link(page))
    const tab = await opened
    await tab.getByRole('heading', { name: 'dashboard' }).waitFor()
    await page.waitForTimeout(300)
    assert.deepEqual(tabs.map((each) => each.url()), [DASHBOARD])
    assert.equal(await tab.evaluate(() => window.opener === null && document.referrer === ''), true)
    assert.equal(page.url(), before, 'a página do console não navega')
    assert.equal(await panel(page).getAttribute('aria-hidden'), 'false', 'o dock continua aberto')
  }))
}

for (const path of ['/', '/hermes']) {
  test(`sem permissão, ${path} não tem dock, iframe nem link, mesmo com instância pronta`, () => {
    const options = { session: fakeSession(), network: { allow: SIGNED_IN, hermes: () => json({ instances: [AGENT] }) } }
    return withPage(app, options, async (page, net) => {
      await page.goto(`${app.origin}${path}`, { waitUntil: 'networkidle' })
      await page.getByRole('heading', { level: 1 }).waitFor()
      assert.equal(await button(page, 'Account menu').isVisible(), true, 'há sessão')
      assert.equal(net.count('hermes'), 0, 'nem pergunta pelas instâncias')
      assert.equal(await panel(page).count(), 0)
      assert.equal(await fab(page).count(), 0)
      assert.equal(await page.locator('iframe').count(), 0)
      assert.equal(await page.locator(`a[href^="${HOST}"]`).count(), 0)
    })
  })
}

const LOSSES = {
  'sem o grupo': (store) => {
    const { user } = store('auth')
    store('auth').user = { ...user, id_token: 'fake.other.token', profile: { ...user.profile, groups: ['plan-free'] } }
  },
  'sem o token': (store) => { store('auth').user = { ...store('auth').user, id_token: '' } }
}
for (const [what, lose] of Object.entries(LOSSES)) {
  test(`sessão que fica ${what} fecha o dock aberto e tira o iframe`, () => withAgent(app, {}, async (page) => {
    await open(page)
    await withStores(page, lose)
    await panel(page).waitFor({ state: 'detached' })
    assert.equal(await page.locator('iframe').count(), 0)
    assert.equal(await fab(page).count(), 0)
    assert.equal(await withStores(page, (store) => store('hermesDock').open), false)
  }))
}

for (const width of [375, 1280]) {
  test(`dock sem terminal a ${width}px: alerta no lugar do iframe, e cabeçalho com alvos de 44px`, () => {
    const options = {
      session: fakeSession({ profile: { sub: 'fake-user', name: 'Test Member', email: AGENT.email, groups: ['plan-pro'] } }),
      network: { allow: SIGNED_IN, hermes: () => json({ instances: [{ ...AGENT, tuiUrl: `${HOST}/other` }] }) },
      viewport: { width, height: 812 },
      reducedMotion: 'reduce'
    }
    return withPage(app, options, async (page) => {
      await page.goto(app.origin)
      await open(page)
      const alert = panel(page).getByRole('alert')
      assert.equal((await alert.textContent()).trim(), 'The panel is open, but the instance is not ready yet.')
      assert.equal(await page.locator('iframe').count(), 0)
      const outer = await panel(page).boundingBox()
      for (const control of [close(page), link(page)]) {
        const box = await control.boundingBox()
        assert.equal(box.width >= 44 && box.height >= 44, true, `${box.width}x${box.height}`)
        assert.equal(box.x >= outer.x && box.x + box.width <= outer.x + outer.width, true, 'dentro do painel')
      }
    })
  })
}

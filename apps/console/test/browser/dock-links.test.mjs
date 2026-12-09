// Links do painel (#89): o terminal abre aba nova, não navega o console, e URL fora de https não monta.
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
const OUTSIDE = `${HOST}/outside`
const AGENT = {
  id: 'agent-1', slug: 'agent-test', hostname: 'agent-test.example.test', email: 'member@example.test', status: 'running', ready: true, plan: 'pro'
}
// Terminal com um link para nova aba e um botão que tenta trocar a página do console.
const FRAMED = `<input aria-label="terminal"><a href="${DASHBOARD}" target="_blank">dashboard</a>
<button onclick="try { top.location.href = '${OUTSIDE}'; document.body.dataset.top = 'sem erro' }
  catch (err) { document.body.dataset.top = err.name }">top</button>`

const panel = (page) => page.locator('[role="dialog"][aria-label="Your agent"]')
const inFrame = (page) => page.frameLocator('iframe')

async function open(page) {
  await button(page, 'Open the agent').click()
  await assertFocused(panel(page).getByRole('button', { name: 'Close' }))
}

test('link aberto de dentro do terminal vai para uma aba nova, e o console fica', () => withAgent(app, { terminalBody: FRAMED }, async (page) => {
  const context = page.context()
  await context.route(DASHBOARD, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>dashboard</h1>' }))
  await open(page)
  const before = page.url()
  const opened = context.waitForEvent('page')
  await inFrame(page).getByRole('link', { name: 'dashboard' }).click()
  const tab = await opened
  await tab.getByRole('heading', { name: 'dashboard' }).waitFor()
  assert.equal(tab.url(), DASHBOARD)
  assert.equal(page.url(), before, 'a página do console não navega')
  assert.equal(await inFrame(page).getByLabel('terminal').count(), 1, 'o terminal continua no iframe')
}))

// Sem o sandbox este caso falha: com o clique, o Chrome deixa o iframe navegar o topo.
test('o terminal não consegue navegar a página do console, nem com clique', () => withAgent(app, { terminalBody: FRAMED }, async (page) => {
  const hits = []
  await page.context().route(OUTSIDE, (route) => {
    hits.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<h1>outside</h1>' })
  })
  await open(page)
  const before = page.url()
  await inFrame(page).getByRole('button', { name: 'top' }).click()
  await inFrame(page).locator('body[data-top]').waitFor({ state: 'attached' })
  await page.waitForTimeout(300)
  assert.equal(page.url(), before)
  assert.deepEqual(hits, [], 'nenhuma carga do destino')
  assert.equal(await panel(page).getAttribute('aria-hidden'), 'false', 'o dock continua aberto')
}))

function refusedPanel(refused, check) {
  const options = {
    session: fakeSession({ profile: { sub: 'fake-user', name: 'Test Member', email: AGENT.email, groups: ['plan-pro'] } }),
    network: { allow: SIGNED_IN, hermes: () => json({ instances: [refused] }) },
    viewport: { width: 1280, height: 812 }
  }
  return withPage(app, options, async (page) => {
    await page.goto(app.origin)
    await open(page)
    await panel(page).getByRole('alert').waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    assert.equal(await panel(page).locator('a[href]').count(), 0)
    await check?.(page)
  })
}

test('tuiUrl e launchUrl fora de https: sem iframe e sem link no painel', () => refusedPanel(
  { ...AGENT, tuiUrl: `http://${AGENT.hostname}/hermes/tui`, launchUrl: 'javascript:alert(1)' },
  async (page) => assert.equal(await page.locator('[href^="javascript:"], [src^="http:"]').count(), 0)
))

// Passa pela regra do https; só a regra do host do console (#98) recusa.
test('tuiUrl e launchUrl no host do console: sem iframe e sem link no painel', () => {
  const { host } = new URL(app.origin)
  return refusedPanel({ ...AGENT, tuiUrl: `https://${host}/hermes/tui`, launchUrl: `https://${host}/hermes` })
})

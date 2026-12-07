import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { ENTRY, returnToOf } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const SIGNING_IN = 'Signing in with your house identity…'
const UNAVAILABLE = /House identity is unavailable/
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })
const spinner = (page) => page.locator('.animate-spin')

// Rota aberta e destino que precisa sobreviver ao login.
const ROUTES = {
  '/': '/',
  '/services?x=1#y': '/services?x=1#y',
  '/host-auth?host=a.brenon.cloud': '/host-auth?host=a.brenon.cloud',
  '/nao/existe': '/nao/existe',
  '/console/billing?x=1#y': '/billing?x=1#y'
}

async function assertSplash(page) {
  await page.getByText(SIGNING_IN).waitFor()
  assert.equal(await spinner(page).count(), 1)
  assert.equal(await retry(page).count(), 0)
  assert.equal(await page.locator('#console-main').count(), 0, 'nenhum conteúdo de conta')
}

async function assertFailure(page, message) {
  await page.getByText(message).waitFor()
  assert.equal(await retry(page).isVisible(), true)
  assert.equal(await spinner(page).count(), 0)
  assert.equal(await page.locator('#console-main').count(), 0, 'nenhum conteúdo de conta')
}

for (const [path, destination] of Object.entries(ROUTES)) {
  test(`${path}: splash até o provedor, uma chamada e um login`, () =>
    withPage(app, { network: { allow: ENTRY, discovery: () => 'hang' } }, async (page, net) => {
      await page.goto(`${app.origin}${path}`)
      await assertSplash(page)
      assert.deepEqual(net.calls, ['discovery'])
    }))

  test(`${path}: falha mostra a mensagem e tentar de novo mantém o destino`, () =>
    withPage(app, { network: { allow: ENTRY, discovery: () => 'abort' } }, async (page, net) => {
      await page.goto(`${app.origin}${path}`)
      await assertFailure(page, UNAVAILABLE)
      assert.equal(net.count('authorize'), 0)
      assert.equal(net.count('discovery'), 1, 'nenhuma tentativa sem clique')
      net.replies.discovery = net.defaults.discovery
      await retry(page).click()
      await page.waitForURL('https://auth.brenon.cloud/**')
      assert.equal(net.count('authorize'), 1)
      assert.equal(await returnToOf(page, net), destination)
    }))
}

test('10 s sem resposta vira falha, e a resposta atrasada não redireciona', () => {
  let release
  const late = new Promise((resolve) => { release = resolve })
  return withPage(app, { network: { allow: ENTRY, discovery: () => late } }, async (page, net) => {
    await page.clock.install()
    await page.goto(`${app.origin}/`)
    await assertSplash(page)
    await page.clock.runFor(9000)
    await assertSplash(page)
    await page.clock.runFor(1500)
    await assertFailure(page, UNAVAILABLE)
    release(net.defaults.discovery())
    await page.clock.runFor(30_000)
    await assertFailure(page, UNAVAILABLE)
    assert.deepEqual(net.calls, ['discovery'])
  })
})

// Com navegação pendente o Playwright não consulta a página: ela mesma anota o que mostra aos 5 s.
test('provedor que não abre a página de login em 10 s vira falha', () =>
  withPage(app, { network: { allow: ENTRY, authorize: () => 'hang' } }, async (page, net) => {
    await page.addInitScript(() => setTimeout(() => { window.seenAt5s = document.body.innerText }, 5000))
    await page.goto(`${app.origin}/services`, { waitUntil: 'commit' })
    await page.getByText(UNAVAILABLE).waitFor({ timeout: 15_000 })
    await assertFailure(page, UNAVAILABLE)
    assert.match(await page.evaluate(() => window.seenAt5s), new RegExp(SIGNING_IN))
    assert.equal(net.count('authorize'), 1)
  }))

test('nova tentativa volta ao splash e o clique duplo faz um login só', () =>
  withPage(app, { network: { allow: ENTRY, discovery: () => 'abort' } }, async (page, net) => {
    await page.goto(`${app.origin}/`)
    await assertFailure(page, UNAVAILABLE)
    net.replies.discovery = () => 'hang'
    await retry(page).dblclick()
    await assertSplash(page)
    assert.equal(net.count('discovery'), 2, 'uma chamada na abertura e uma no clique')
  }))

// O Chrome controlado pelo Playwright descarta a página do cache. O 204 deixa a página
// onde está depois do redirect, e o teste envia o evento que o navegador manda na restauração.
test('voltar do provedor com a página em cache mostra tentar de novo', () =>
  withPage(app, { network: { allow: ENTRY, authorize: () => ({ status: 204 }) } }, async (page, net) => {
    await page.goto(`${app.origin}/services?x=1#y`, { waitUntil: 'commit' })
    await assertSplash(page)
    while (!net.count('authorize')) await page.waitForTimeout(20)
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    await assertFailure(page, 'Sign-in was not completed.')
    assert.equal(net.count('authorize'), 1, 'nenhum login sem clique')
    net.replies.authorize = net.defaults.authorize
    await retry(page).click()
    await page.waitForURL('https://auth.brenon.cloud/**')
    assert.equal(net.count('authorize'), 2)
    assert.equal(await returnToOf(page, net), '/services?x=1#y')
  }))

test('/auth/continue trata a falha e deixa tentar de novo', () =>
  withPage(app, { network: { allow: ENTRY, discovery: () => 'abort' } }, async (page, net) => {
    await page.goto(`${app.origin}/auth/continue`)
    await assertFailure(page, UNAVAILABLE)
    assert.equal(net.count('discovery'), 1)
  }))

test('a tela de falha está em português', () =>
  withPage(app, { locale: 'pt-BR', network: { allow: ENTRY, discovery: () => 'abort' } }, async (page) => {
    await page.goto(`${app.origin}/`)
    await page.getByText(/A identidade da casa não está disponível/).waitFor()
    await page.getByRole('button', { name: 'Tentar entrar de novo' }).waitFor()
  }))

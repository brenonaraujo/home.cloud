// Pessoa já logada: uso normal, saída e atualização da sessão com o provedor fora.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, returnToOf, SIGN_OUT, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALLOW = [...SIGNED_IN, ...SIGN_OUT, 'discovery', 'authorize']
const UNAVAILABLE = /House identity is unavailable/
const SIGNED_OUT = /^https:\/\/(brenon\.cloud\/$|auth\.brenon\.cloud\/.*end-session)/
const END_SESSION = /^https:\/\/auth\.brenon\.cloud\/.*end-session/
const shell = (page) => page.locator('#console-main')
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })
const refresh = (page) => page.getByRole('button', { name: 'Sign in again' })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const member = (network, run, session = fakeSession()) =>
  withPage(app, { network: { allow: ALLOW, ...network }, session, viewport: { width: 1280, height: 800 } }, run)

async function open(page, path) {
  await page.goto(`${app.origin}${path}`)
  await shell(page).waitFor()
}

async function signOut(page) {
  await page.locator('[aria-controls="console-session-menu"]').click()
  await page.locator('#console-session-menu button').click({ noWaitAfter: true })
}

test('pessoa logada abre, navega, recarrega e sai', () => member({}, async (page, net) => {
  await open(page, '/')
  await page.locator('a[href="/services"]').first().click()
  await page.waitForURL('**/services')
  await page.reload()
  await shell(page).waitFor()
  assert.equal(net.count('discovery') + net.count('authorize'), 0, 'com sessão, o provedor não é chamado')
  await signOut(page)
  await page.waitForURL(END_SESSION)
  assert.equal(net.count('endSession'), 1)
  assert.equal(net.count('authorize'), 0)
  await page.goto(`${app.origin}/services`)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL('https://auth.brenon.cloud/**/authorize/**')
  assert.equal(net.count('authorize'), 1, 'depois de sair, é preciso entrar de novo')
  assert.equal(net.authorizeUrls.at(-1).searchParams.get('prompt'), 'login')
}))

test('sair e voltar com a página em cache deixa entrar de novo', () => {
  const stay = () => ({ status: 204 })
  return member({ site: stay, endSession: stay, authorize: stay }, async (page, net) => {
    await page.clock.install()
    await open(page, '/account')
    await signOut(page)
    while (!net.count('site') && !net.count('endSession')) await sleep(20)
    await sleep(200)
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    await retry(page).waitFor()
    assert.equal(await shell(page).count(), 0)
    await retry(page).click()
    while (!net.count('authorize')) await sleep(20)
    await page.clock.runFor(10_500)
    await page.getByText(UNAVAILABLE).waitFor()
    net.replies.authorize = net.defaults.authorize
    await retry(page).click()
    await page.waitForURL('https://auth.brenon.cloud/**/authorize/**')
    assert.equal(await returnToOf(page, net), '/account')
  })
})

test('sessão que expira em uso: continua na tela, e ao recarregar sem provedor há tentar de novo', () => {
  const session = fakeSession({ expires_at: Math.floor(Date.now() / 1000) + 3 })
  return member({ discovery: () => 'abort' }, async (page) => {
    await open(page, '/account')
    await sleep(4000)
    await page.locator('a[href="/services"]').first().click()
    await page.waitForURL('**/services')
    assert.equal(await shell(page).isVisible(), true)
    await page.reload()
    await page.getByText(UNAVAILABLE).waitFor()
    assert.equal(await retry(page).isVisible(), true)
  }, session)
})

test('atualizar sessão com o provedor fora avisa e mantém a pessoa no console', () =>
  member({ discovery: () => 'abort' }, async (page, net, logs) => {
    await open(page, '/account')
    await refresh(page).click()
    await page.getByRole('alert').filter({ hasText: UNAVAILABLE }).waitFor()
    assert.equal(await shell(page).isVisible(), true)
    assert.equal(logs.some((line) => line.includes('login_new')), false, 'sem erro solto no console')
    await page.locator('a[href="/services"]').first().click()
    await page.waitForURL('**/services')
    assert.equal(await shell(page).isVisible(), true)
    assert.equal(net.count('authorize'), 0)
  }))

test('atualizar sessão na cobrança com o provedor fora também avisa', () => {
  const billing = () => json({ plan: 'pro', status: 'active', customerId: 'fake' })
  return member({ discovery: () => 'abort', billing }, async (page) => {
    await open(page, '/billing')
    await page.getByRole('button', { name: 'Refresh session' }).click()
    await page.getByRole('alert').first().waitFor()
    assert.equal(await page.getByRole('alert').count(), 1, 'um aviso só')
    assert.equal(await shell(page).isVisible(), true)
  })
})

const LEAVE = {
  'a saída': () => {
    document.querySelector('[aria-controls="console-session-menu"]').click()
    setTimeout(() => document.querySelector('#console-session-menu button').click(), 100)
  },
  'a ida ao site': () => document.querySelector('header a[href="https://brenon.cloud/"]').click()
}

// Com navegação pendente o Playwright não alcança a página: os cliques partem dela mesma.
for (const [name, leave] of Object.entries(LEAVE)) {
  test(`o limite da atualização não interrompe ${name} iniciada depois`, () => {
    const late = async () => { await sleep(4000); return { contentType: 'text/html', body: 'bye' } }
    return member({ authorize: () => 'hang', site: late, endSession: late }, async (page, net) => {
      await open(page, '/account')
      await page.evaluate(`setTimeout(${leave}, 8000)`)
      await refresh(page).click({ noWaitAfter: true })
      const deadline = Date.now() + 16_000
      while (!SIGNED_OUT.test(page.url()) && Date.now() < deadline) await sleep(50)
      assert.match(page.url(), SIGNED_OUT)
      assert.equal(net.count('authorize'), 1)
    })
  })
}

test('atualização pendente não leva ao provedor quem já pediu para sair', () => {
  let release
  const first = new Promise((resolve) => { release = resolve })
  const site = async () => { await sleep(2000); return { contentType: 'text/html', body: 'site' } }
  return member({ discovery: () => first, site, endSession: site }, async (page, net) => {
    await open(page, '/account')
    await refresh(page).click()
    while (!net.count('discovery')) await sleep(20)
    net.replies.discovery = () => 'hang'
    await signOut(page)
    release(net.defaults.discovery())
    // A consulta da saída não responde: o site abre depois do limite de 10 s.
    await page.waitForURL(SIGNED_OUT, { timeout: 15_000 })
    assert.equal(net.count('authorize'), 0)
  })
})

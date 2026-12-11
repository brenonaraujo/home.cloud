// Depois do Sair: sessão anterior recolocada, saída interrompida, outra aba e login novo.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, callbackUrl, fakeSession, SIGN_OUT, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALLOW = [...SIGNED_IN, ...SIGN_OUT, ...CALLBACK, 'authorize', 'checkout', 'payment']
const EMAIL = 'member@example.test'
const { key } = fakeSession()
const END_SESSION = /^https:\/\/auth\.brenon\.cloud\/.*end-session/
const AUTHORIZE = /^https:\/\/auth\.brenon\.cloud\/.*\/authorize\//
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const delayed = (ms, reply) => async () => { await sleep(ms); return reply() }
const shell = (page) => page.locator('#console-main')
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })
const signInButton = (page) => page.getByRole('button', { name: 'Sign in', exact: true })
const stored = (page) => page.evaluate((name) => sessionStorage.getItem(name), key)

async function open(page, path = '/account') {
  await page.goto(`${app.origin}${path}`)
  await shell(page).waitFor()
}

const member = (run, path) => withPage(app, {
  network: { allow: ALLOW }, session: fakeSession(), viewport: { width: 1280, height: 800 }
}, async (page, net) => {
  await open(page, path)
  await run(page, net)
})

/** O clique parte da própria página: com navegação pendente o Playwright não a alcança. */
const signOut = (page) => page.evaluate(() => {
  const leave = () => [...document.querySelectorAll('#console-main button')].find((el) => el.textContent.includes('Sign out')).click()
  setTimeout(leave)
})

async function signOutFully(page) {
  await signOut(page)
  await page.waitForURL(END_SESSION)
}

/** Depois da saída, só o clique entra, e pede a senha de novo. Sem marca (`held: false`), entra sozinho. */
async function signIn(page, net, { held = true } = {}) {
  await page.goto(`${app.origin}/account`, { waitUntil: 'commit' })
  if (held) await signInButton(page).click()
  await page.waitForURL(AUTHORIZE)
  assert.equal(net.authorizeUrls.at(-1).searchParams.get('prompt'), held ? 'login' : null)
  await page.goto(callbackUrl(net))
  await shell(page).getByText(EMAIL).first().waitFor()
}

test('carga nova com a sessão de antes da saída pede login e apaga a sessão', () => member(async (page, net) => {
  const old = await stored(page)
  await signOutFully(page)
  net.replies.discovery = () => 'abort'
  await page.goto(`${app.origin}/brenon-cloud-logo.png`)
  await page.evaluate(([name, value]) => sessionStorage.setItem(name, value), [key, old])
  await page.goto(`${app.origin}/account`)
  await signInButton(page).waitFor()
  assert.equal(net.count('authorize'), 0)
  assert.equal(await shell(page).count(), 0)
  assert.equal((await page.content()).includes(EMAIL), false)
  assert.equal(await stored(page), null)
}))

test('sessão de um login anterior à saída também não volta, e a do login seguinte vale', () => member(async (page, net) => {
  await signOutFully(page)
  await signIn(page, net)
  const old = await stored(page)
  await signOutFully(page)
  await signIn(page, net)
  await page.evaluate(([name, value]) => {
    sessionStorage.setItem(name, value)
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  }, [key, old])
  await retry(page).waitFor()
  assert.equal(await shell(page).count(), 0)
  assert.equal(await stored(page), null)
}))

test('sair e entrar 5 vezes: cada login vale, inclusive ao recarregar', () => member(async (page, net) => {
  for (let i = 1; i <= 5; i += 1) {
    await signOutFully(page)
    await signIn(page, net)
    await page.reload()
    await shell(page).waitFor()
    assert.equal(net.count('endSession'), i)
    assert.equal(net.count('authorize'), i)
  }
}))

test('a marca da saída não tem dado da conta', () => member(async (page) => {
  await signOutFully(page)
  await page.goto(`${app.origin}/brenon-cloud-logo.png`)
  const mark = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([name]) => name.startsWith('brenon-console-signout'))))
  assert.deepEqual(Object.keys(mark).sort(), ['brenon-console-signout', 'brenon-console-signout-pending'])
  assert.match(mark['brenon-console-signout'], /^[0-9a-f-]{36}$/)
  assert.equal(mark['brenon-console-signout-pending'], 'sent')
}))

for (const slow of ['discovery', 'endSession']) {
  test(`recarregar durante a saída, com ${slow} pendente, retoma a saída`, () => member(async (page, net) => {
    net.replies[slow] = delayed(1500, net.defaults[slow])
    await page.evaluate(() => setTimeout(() => location.reload(), 500))
    await signOut(page)
    await page.waitForURL(END_SESSION, { timeout: 10_000 })
    assert.equal(net.count('endSession'), slow === 'discovery' ? 1 : 2)
    assert.equal(net.count('authorize'), 0)
    net.replies[slow] = net.defaults[slow]
    await signIn(page, net)
  }))
}

test('saída retomada com o provedor fora termina no site e não se repete', () => member(async (page, net) => {
  net.replies.discovery = () => 'hang'
  await signOut(page)
  while (!net.count('discovery')) await sleep(20)
  net.replies.discovery = () => 'abort'
  await page.reload({ waitUntil: 'commit' })
  await page.waitForURL('https://brenon.cloud/')
  net.replies.discovery = net.defaults.discovery
  await signIn(page, net)
  assert.equal(net.count('endSession'), 0)
}))

test('sair com a página de pagamento ainda abrindo encerra a sessão', () => member(async (page, net) => {
  net.replies.payment = delayed(900, net.defaults.payment)
  net.replies.discovery = delayed(1500, net.defaults.discovery)
  await page.evaluate(() => {
    const click = (css) => document.querySelector(css).click()
    const upgrade = [...document.querySelectorAll('button')].find((el) => el.textContent.includes('Upgrade'))
    upgrade.click()
    setTimeout(click, 400, '[aria-controls="console-session-menu"]')
    setTimeout(click, 550, '#console-session-menu button')
  })
  // Cancelar a ida ao pagamento faz o waitForURL falhar.
  for (let i = 0; i < 100 && !END_SESSION.test(page.url()); i += 1) await sleep(50)
  assert.match(page.url(), END_SESSION)
  assert.equal(net.count('payment'), 1, 'a página de pagamento já estava abrindo')
  assert.equal(net.count('endSession'), 1)
}, '/billing'))

test('sair em uma aba tira a conta da outra, que continua no lugar e pede login', () => member(async (page, net) => {
  const other = await page.context().newPage()
  await open(other)
  await signOutFully(page)
  await retry(other).waitFor()
  // F3: a sessão terminou de verdade em outra aba; não é um login novo que falhou.
  await other.getByText('You signed out of the console.').waitFor()
  assert.equal(await other.getByText('Sign-in was not completed.').count(), 0)
  assert.equal(await shell(other).count(), 0)
  assert.equal(await stored(other), null)
  assert.equal(net.count('endSession') + net.count('site'), 1, 'só a aba do Sair navega')
  await other.reload()
  await signInButton(other).waitFor()
  assert.equal(net.count('authorize'), 0)
  assert.equal(net.count('endSession'), 1)
}))

test('sem poder gravar no localStorage, o Sair funciona', () => member(async (page, net) => {
  await page.evaluate(() => {
    const { setItem } = Storage.prototype
    Storage.prototype.setItem = function set(...args) {
      if (this === localStorage) throw new DOMException('full', 'QuotaExceededError')
      return setItem.apply(this, args)
    }
  })
  await signOutFully(page)
  assert.equal(net.count('endSession'), 1)
  await signIn(page, net, { held: false })
}))

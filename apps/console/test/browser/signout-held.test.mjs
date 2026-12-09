// Depois do Sair, com a sessão do provedor ainda viva: nada entra sozinho até um login novo.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { CALLBACK, callbackUrl, fakeSession, SIGN_OUT, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ALLOW = [...SIGNED_IN, ...SIGN_OUT, ...CALLBACK, 'authorize']
const END_SESSION = /^https:\/\/auth\.brenon\.cloud\/.*end-session/
const AUTHORIZE = /^https:\/\/auth\.brenon\.cloud\/.*\/authorize\//
const PENDING = 'brenon-console-signout-pending'
const RUNS = 20
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const shell = (page) => page.locator('#console-main')
const signIn = (page) => page.getByRole('button', { name: 'Sign in', exact: true })
const spinner = (page) => page.locator('.animate-spin')
const pending = (page) => page.evaluate((name) => localStorage.getItem(name), PENDING)

/** Provedor com sessão viva: sem `prompt=login`, devolve na hora ao console com um código. */
function aliveProvider(net) {
  return () => {
    if (net.authorizeUrls.at(-1).searchParams.get('prompt') === 'login') return net.defaults.authorize()
    return { contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(callbackUrl(net))})</script>` }
  }
}

const member = (run) => withPage(app, {
  network: { allow: ALLOW }, session: fakeSession(), viewport: { width: 1280, height: 800 }
}, async (page, net) => {
  net.replies.authorize = aliveProvider(net)
  await page.goto(`${app.origin}/account`)
  await shell(page).waitFor()
  await run(page, net)
})

/** O clique parte da própria página: com navegação pendente o Playwright não a alcança. */
const startSignOut = (page) => page.evaluate(() => {
  const leave = () => [...document.querySelectorAll('#console-main button')].find((el) => el.textContent.includes('Sign out')).click()
  setTimeout(leave)
})

async function signOut(page) {
  await startSignOut(page)
  await page.waitForURL(END_SESSION)
}

async function assertBarred(page, net) {
  await signIn(page).waitFor()
  await sleep(300)
  assert.equal(await shell(page).count(), 0, 'sem a conta na tela')
  assert.equal(net.count('authorize'), 0, 'nenhuma ida ao provedor sem clique')
  assert.equal(await spinner(page).count(), 0, 'a tela de saída espera o clique, sem indicador')
}

/** Saída ainda antes do provedor: a carga nova retoma a saída. Depois dele: tela de entrar. */
async function assertNoEntry(page, net, sent) {
  if (sent) return assertBarred(page, net)
  await page.waitForURL(END_SESSION)
  await sleep(300)
  assert.equal(net.count('authorize'), 0, 'nenhuma ida ao provedor sem clique')
}

const CASES = {
  'fechar a aba e abrir outra': async (page) => {
    const context = page.context()
    await page.close()
    return [await context.newPage(), '/account']
  },
  'apertar Enter na barra com a mesma URL': (page) => [page, '/account'],
  'abrir outra rota': (page) => [page, '/services'],
  'abrir outra aba durante a saída': async (page) => [await page.context().newPage(), '/billing']
}

/** Metade das vezes logo depois do clique, com a consulta ao provedor ainda pendente. */
async function leave(page, net, sent) {
  if (sent) return signOut(page)
  net.replies.discovery = async () => { await sleep(400); return net.defaults.discovery() }
  await startSignOut(page)
  while (!net.count('discovery')) await sleep(10)
}

for (const [name, act] of Object.entries(CASES)) {
  test(`sair e ${name}: ${RUNS} de ${RUNS} sem entrar sozinho`, async () => {
    const failed = []
    for (let i = 0; i < RUNS; i += 1) {
      const sent = i % 2 === 0
      await member(async (page, net) => {
        await leave(page, net, sent)
        const [target, path] = await act(page)
        await target.goto(`${app.origin}${path}`)
        await assertNoEntry(target, net, sent)
      }).catch((err) => failed.push(`${i + 1} (${sent ? 'enviada' : 'iniciada'}): ${err.message}`))
    }
    assert.equal(failed.length, 0, `${failed.length} de ${RUNS} falharam\n${failed.join('\n')}`)
  })
}

test('depois da saída, abrir o console 5 vezes seguidas não repete a saída', () => member(async (page, n) => {
  await signOut(page)
  for (let i = 0; i < 5; i += 1) {
    await page.goto(`${app.origin}/account`)
    await assertBarred(page, n)
  }
  assert.equal(n.count('endSession'), 1)
  assert.equal(await pending(page), 'sent')
}))

test('com a marca enviada, o clique em entrar pede login ao provedor e volta à rota barrada', () => member(async (page, n) => {
  await signOut(page)
  await page.goto(`${app.origin}/services`)
  await signIn(page).click()
  await page.waitForURL(AUTHORIZE)
  const sent = n.authorizeUrls.at(-1).searchParams
  assert.equal(sent.get('prompt'), 'login')
  assert.equal(n.count('authorize'), 1)
  await page.goto(callbackUrl(n))
  await shell(page).waitFor()
  assert.equal(new URL(page.url()).pathname, '/services')
  assert.equal(await pending(page), null, 'o login concluído apaga a marca')
}))

test('sem saída antes, o login não pede a senha de novo', () => withPage(app, { network: { allow: ['discovery', 'authorize'] } }, async (page, n) => {
  await page.goto(`${app.origin}/services`, { waitUntil: 'commit' })
  await page.waitForURL(AUTHORIZE)
  assert.equal(n.authorizeUrls.at(-1).searchParams.get('prompt'), null)
}))

for (const reply of ['access_denied', 'login_required']) {
  test(`callback com erro (${reply}) mantém a marca e não entra sozinho depois`, () => member(async (page, n) => {
    await signOut(page)
    await page.goto(`${app.origin}/account`)
    await signIn(page).click()
    await page.waitForURL(AUTHORIZE)
    await page.goto(callbackUrl(n, { error: reply }))
    await page.getByText('Sign-in was not completed.').waitFor()
    assert.equal(await pending(page), 'sent')
    await page.goto(`${app.origin}/account`)
    await signIn(page).waitFor()
    await sleep(300)
    assert.equal(n.count('authorize'), 1)
    assert.equal(n.count('token'), 0)
  }))
}

test('a tela de saída não mostra o indicador; o clique em entrar o traz de volta', () => member(async (page, n) => {
  await signOut(page)
  await page.goto(`${app.origin}/account`)
  await assertBarred(page, n)
  n.replies.discovery = () => 'hang'
  await signIn(page).click()
  await page.getByText('Signing in with your house identity…').waitFor()
  assert.equal(await spinner(page).count(), 1)
  assert.equal(await signIn(page).count(), 0)
}))

// Página restaurada do cache do navegador (pageshow com persisted): a tela segue a sessão guardada.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const EMAIL = 'member@example.test'
const { key } = fakeSession()
const shell = (page) => page.locator('#console-main')
const retry = (page) => page.getByRole('button', { name: 'Try signing in again' })

const member = (run) => withPage(app, {
  network: { allow: [...SIGNED_IN, 'site'] }, session: fakeSession(), viewport: { width: 1280, height: 800 }
}, async (page, net) => {
  await page.goto(`${app.origin}/account`)
  await shell(page).getByText(EMAIL).first().waitFor()
  await page.evaluate(() => { window.kept = true })
  await run(page, net)
})

/** Troca a sessão guardada (null apaga, undefined mantém) e restaura a página. */
const restore = (page, value) => page.evaluate(({ name, next }) => {
  if (next === null) sessionStorage.removeItem(name)
  else if (next) sessionStorage.setItem(name, next)
  dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
}, { name: key, next: value })

const STALE = {
  'sem sessão': null,
  'com sessão vencida': fakeSession({ expires_at: 1 }).value,
  'com sessão ilegível': '{'
}
for (const [name, value] of Object.entries(STALE)) {
  test(`página restaurada ${name} mostra só o convite para entrar`, () => member(async (page, net) => {
    await page.locator('[aria-controls="console-session-menu"]').click()
    await restore(page, value)
    await retry(page).waitFor()
    await page.waitForTimeout(500)
    assert.equal(await shell(page).count(), 0)
    const html = await page.content()
    assert.equal(html.includes(EMAIL) || html.includes('Test Member'), false)
    assert.equal(page.url(), `${app.origin}/account`)
    assert.equal(net.count('site'), 0, 'nada navega sem um clique')
  }))
}

test('página restaurada com sessão válida continua em uso', () => member(async (page) => {
  await restore(page)
  await page.waitForTimeout(500)
  assert.equal(await shell(page).getByText(EMAIL).first().isVisible(), true)
  await page.locator('a[href="/services"]').first().click()
  await page.waitForURL('**/services')
  assert.equal(await shell(page).isVisible(), true)
  assert.equal(await page.evaluate(() => window.kept), true, 'sem recarregar')
}))

test('página restaurada com a sessão de outra pessoa abre a conta dela', () => member(async (page) => {
  const profile = { sub: 'other-user', name: 'Other Member', email: 'other@example.test', groups: ['plan-free'] }
  await restore(page, fakeSession({ profile }).value)
  await shell(page).getByText('other@example.test').first().waitFor()
  assert.equal((await page.content()).includes(EMAIL), false)
  assert.equal(await page.evaluate(() => window.kept), undefined, 'a página recomeça do zero')
}))

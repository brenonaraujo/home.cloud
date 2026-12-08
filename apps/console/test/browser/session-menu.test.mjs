// Topbar: menu de sessão por teclado, uma chamada por clique em Sair, e identidade só com o menu aberto.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, SIGNED_IN } from './network.mjs'
import { assertFocused, button, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const EMAIL = 'member@example.test'
const trigger = (page) => button(page, 'Account menu')
const menu = (page) => page.getByRole('menu', { name: 'Account menu' })
const items = (page) => page.getByRole('menuitem')
const item = (page, name) => page.getByRole('menuitem', { name, exact: true })

async function openWith(page, key) {
  await trigger(page).focus()
  await page.keyboard.press(key)
  await menu(page).waitFor()
}

async function assertClosed(page) {
  await menu(page).waitFor({ state: 'detached' })
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'false')
}

/** Troca o logout da store por um contador: a página fica, e cada chamada mostra quantos argumentos teve. */
const countLogouts = (page) => page.evaluate(() => {
  const { $pinia } = document.querySelector('#app').__vue_app__.config.globalProperties
  window.logouts = []
  $pinia._s.get('auth').logout = (...args) => { window.logouts.push(args.length) }
})

test('menu de sessão: ordem, papéis e alvos de toque', () => withAgent(app, {}, async (page) => {
  assert.equal(await trigger(page).getAttribute('aria-haspopup'), 'menu')
  assert.equal(await trigger(page).getAttribute('aria-controls'), 'console-session-menu')
  await assertClosed(page)
  await openWith(page, 'Enter')
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'true')
  assert.equal(await menu(page).getAttribute('id'), 'console-session-menu')
  const names = (await items(page).allTextContents()).map((text) => text.trim())
  assert.deepEqual(names, ['Account', 'Billing', 'Sign out'])
  const targets = await menu(page).locator('a').evaluateAll((all) => all.map((el) => el.getAttribute('href')))
  assert.deepEqual(targets, ['/account', '/billing'], 'avisos e saúde da casa ficam fora do menu')
  for (const entry of await items(page).all()) {
    assert.equal(await entry.getAttribute('tabindex'), '-1')
    assert.equal((await entry.boundingBox()).height >= 44, true)
  }
}))

test('menu de sessão: setas dão a volta, Home e End vão às pontas, Esc devolve o foco', () => withAgent(app, {}, async (page) => {
  for (const key of ['Enter', 'Space', 'ArrowDown']) {
    await openWith(page, key)
    await assertFocused(items(page).first(), `${key} abre no primeiro`)
    await page.keyboard.press('Escape')
    await assertClosed(page)
    await assertFocused(trigger(page), 'Esc devolve o foco')
  }
  await openWith(page, 'ArrowUp')
  await assertFocused(items(page).last(), 'seta para cima abre no último')
  for (const [key, index] of [['ArrowDown', 0], ['ArrowUp', 2], ['Home', 0], ['ArrowDown', 1], ['End', 2]]) {
    await page.keyboard.press(key)
    await assertFocused(items(page).nth(index), `${key} vai para ${index}`)
  }
}))

test('menu de sessão: Tab, clique fora e segundo clique no botão fecham', () => withAgent(app, {}, async (page) => {
  await openWith(page, 'Enter')
  await page.keyboard.press('Tab')
  await assertClosed(page)
  await trigger(page).click()
  await menu(page).waitFor()
  const url = page.url()
  // O título não é link nem botão: se o clique navegasse, a troca de rota fecharia o menu.
  await page.getByRole('heading', { level: 1 }).click()
  await assertClosed(page)
  assert.equal(page.url(), url, 'o clique fora não navega')
  await trigger(page).click()
  await menu(page).waitFor()
  await trigger(page).click()
  await assertClosed(page)
}))

test('menu de sessão: fecha ao navegar pelo item e pelo histórico', () => withAgent(app, {}, async (page) => {
  await openWith(page, 'Enter')
  await assertFocused(items(page).first())
  await page.keyboard.press('Enter')
  await page.waitForURL('**/account')
  await assertClosed(page)
  await trigger(page).click()
  await item(page, 'Billing').click()
  await page.waitForURL('**/billing')
  await assertClosed(page)
  await openWith(page, 'Enter')
  await page.goBack()
  await page.waitForURL('**/account')
  await assertClosed(page)
}))

async function pressLast(page, key) {
  await page.keyboard.press('End')
  await assertFocused(item(page, 'Sign out'))
  await page.keyboard.press(key)
}
const SIGN_OUT = {
  'clique do mouse': (page) => item(page, 'Sign out').click(),
  Enter: (page) => pressLast(page, 'Enter'),
  Espaço: (page) => pressLast(page, 'Space')
}
for (const [how, act] of Object.entries(SIGN_OUT)) {
  test(`Sair com ${how} chama logout uma vez, sem argumento`, () => withAgent(app, {}, async (page) => {
    await countLogouts(page)
    await openWith(page, 'Enter')
    await assertFocused(items(page).first())
    assert.deepEqual(await page.evaluate(() => window.logouts), [], 'abrir o menu não sai')
    await act(page)
    await page.waitForFunction(() => window.logouts.length > 0)
    await page.waitForTimeout(100)
    assert.deepEqual(await page.evaluate(() => window.logouts), [0])
  }))
}

test('menu de sessão: escolher um item fecha, sem trocar de página', () => withAgent(app, {}, async (page) => {
  await countLogouts(page)
  const url = page.url()
  await openWith(page, 'Enter')
  await item(page, 'Sign out').click()
  await assertClosed(page)
  assert.deepEqual(await page.evaluate(() => window.logouts), [0])
  assert.equal(page.url(), url, 'o item não navega')
}))

test('o bloco de nome e e-mail só existe com o menu aberto, e o e-mail é só texto', () => withAgent(app, {}, async (page) => {
  const header = page.locator('header').first()
  const hasEmail = () => header.evaluate((el, email) => el.outerHTML.includes(email), EMAIL)
  assert.equal(await hasEmail(), false, 'fechado')
  assert.equal(await header.getByText('Test Member').count(), 1, 'fechado, só o rótulo do botão')
  await openWith(page, 'Enter')
  await menu(page).getByText('Test Member', { exact: true }).waitFor()
  await menu(page).getByText(EMAIL, { exact: true }).waitFor()
  const leaks = await page.evaluate((email) => [...document.querySelectorAll('*')]
    .flatMap((el) => [...el.attributes]).filter((attr) => attr.value.includes(email)).map((attr) => attr.name), EMAIL)
  assert.deepEqual(leaks, [])
  await page.keyboard.press('Escape')
  await assertClosed(page)
  assert.equal(await hasEmail(), false, 'fechado de novo')
}))

test('clicar no nome ou no e-mail não fecha o menu', () => withAgent(app, {}, async (page) => {
  await openWith(page, 'Enter')
  for (const text of ['Test Member', EMAIL]) {
    await menu(page).getByText(text, { exact: true }).click()
    await page.waitForTimeout(50)
    assert.equal(await menu(page).isVisible(), true, text)
  }
}))

const withProfile = (profile, width, run) => withPage(app, {
  session: fakeSession({ profile: { sub: 'fake-user', groups: ['plan-free'], ...profile } }),
  network: { allow: SIGNED_IN },
  viewport: { width, height: 812 }
}, async (page) => {
  await page.goto(app.origin)
  await page.getByRole('main').waitFor()
  await run(page)
})

test('nome com HTML aparece como texto', () => {
  const name = '<img src=x onerror="window.injected=1"> Ada'
  return withProfile({ name, email: EMAIL }, 1280, async (page) => {
    await openWith(page, 'Enter')
    await menu(page).getByText(name, { exact: true }).waitFor()
    assert.equal(await page.locator('header img').count(), 0)
    assert.equal(await page.evaluate(() => window.injected), undefined)
  })
})

test('sem nome, o botão mostra o e-mail, e o menu não o repete', () => withProfile({ email: EMAIL }, 375, async (page) => {
  assert.equal(await trigger(page).getByText(EMAIL).isVisible(), true)
  await openWith(page, 'Enter')
  assert.equal(await menu(page).getByText(EMAIL).count(), 1)
}))

for (const width of [375, 768, 1280]) {
  test(`a ${width}px, nome e e-mail longos não estouram o botão, o menu nem a tela`, () => {
    const profile = { name: 'A very long member name '.repeat(5).trim(), email: `${'long-address-'.repeat(6)}@example.test` }
    return withProfile(profile, width, async (page) => {
      const box = await trigger(page).boundingBox()
      assert.equal(box.width >= 44 && box.height >= 44, true, 'o botão não encolhe')
      assert.equal(box.width <= 200 && box.x + box.width <= width, true, `botão com ${box.width}px`)
      await openWith(page, 'Enter')
      const list = await menu(page).boundingBox()
      assert.equal(list.width, 240)
      assert.equal(list.x >= 0 && list.x + list.width <= width, true, 'menu dentro da tela')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    })
  })

  test(`a ${width}px, a topbar mostra o que cabe, com alvos de 44px`, () => withAgent(app, { width }, async (page) => {
    const header = page.locator('header').first()
    const wide = width >= 1024
    assert.equal(await trigger(page).getByText('Test Member', { exact: true }).isVisible(), true, 'nome visível')
    const controls = [
      ['menu lateral', header.locator('button').first(), !wide],
      ['site', header.locator('a[href="https://brenon.cloud/"]'), wide],
      ['plano', header.locator('a[href="/billing"]'), wide],
      ['idioma', header.locator('[aria-controls="console-language-menu"]'), wide],
      ['avisos', header.locator('a[href="/notifications"]'), true],
      ['sessão', trigger(page), true]
    ]
    for (const [name, locator, visible] of controls) {
      assert.equal(await locator.isVisible(), visible, name)
      if (!visible) continue
      const box = await locator.boundingBox()
      assert.equal(box.height >= 44, true, `${name}: altura ${box.height}`)
      // O link do plano tem a largura do selo.
      if (name !== 'plano') assert.equal(box.width >= 44, true, `${name}: largura ${box.width}`)
    }
  }))
}

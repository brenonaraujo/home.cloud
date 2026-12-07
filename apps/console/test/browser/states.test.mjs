// Foco visível e contraste medidos com o estado ativado de verdade, e o título do /host-auth.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession } from './network.mjs'
import { assertFocused, button, contrast, focusRing, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const TEXT = 4.5
const CONTROL = 3

async function assertRatio(locator, min, what, ...how) {
  const ratio = await contrast(locator, ...how)
  assert.equal(ratio >= min, true, `${what}: ${ratio}:1, mínimo ${min}:1`)
}

async function assertRing(locator, what) {
  const ring = await focusRing(locator)
  assert.equal(ring.style, 'solid', `${what}: contorno`)
  assert.equal(ring.width, 2, `${what}: espessura`)
  assert.equal(ring.ratio >= CONTROL, true, `${what}: contorno a ${ring.ratio}:1`)
}

/** Abre pelo teclado e passa por todos os itens; devolve quantos viu. */
async function checkMenu(page, trigger, role) {
  await trigger.focus()
  await page.keyboard.press('Enter')
  const items = page.getByRole(role)
  await assertFocused(items.first())
  const total = await items.count()
  for (let i = 0; i < total; i += 1) {
    const item = items.nth(i)
    const name = (await item.textContent()).trim()
    await assertFocused(item)
    await assertRing(item, name)
    await assertRatio(item, TEXT, `${name} com foco`)
    await item.hover()
    await assertRatio(item, TEXT, `${name} com foco e hover`)
    await page.mouse.move(0, 0)
    await page.keyboard.press('ArrowDown')
    if (total > 1) await assertRatio(item, TEXT, `${name} em repouso`)
    await item.hover()
    await assertRatio(item, TEXT, `${name} com hover`)
    await page.mouse.move(0, 0)
  }
  await page.keyboard.press('Escape')
  return total
}

test('menu de sessão: foco visível e contraste em todo item, inclusive Sair', () =>
  withAgent(app, {}, async (page) => {
    assert.equal(await checkMenu(page, button(page, 'Account menu'), 'menuitem'), 3)
  }))

test('"Sair" com foco é legível', () => withAgent(app, {}, async (page) => {
  await button(page, 'Account menu').focus()
  await page.keyboard.press('ArrowUp')
  const signOut = page.getByRole('menuitem', { name: 'Sign out' })
  await assertFocused(signOut)
  await assertRatio(signOut, TEXT, 'Sair com foco')
}))

test('menu de idioma: foco visível e contraste em todo item', () =>
  withAgent(app, {}, async (page) => {
    const trigger = page.locator('header').getByRole('button', { name: /^Language/ })
    assert.equal(await checkMenu(page, trigger, 'menuitemradio'), 2)
  }))

test('menu do kit (BcMenuItem): foco visível e contraste em todo item', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    assert.equal(await checkMenu(page, button(page, 'More actions'), 'menuitem'), 3)
  }))

test('abas: foco visível na aba e no painel', () => withAgent(app, { path: '/hermes' }, async (page) => {
  const tab = page.getByRole('tab', { selected: true })
  await tab.focus()
  await page.keyboard.press('ArrowRight')
  await assertFocused(tab)
  await assertRing(tab, 'aba')
  await page.keyboard.press('Tab')
  await assertFocused(page.getByRole('tabpanel'))
  await assertRing(page.getByRole('tabpanel'), 'painel')
}))

test('botão de perigo: texto legível em repouso, hover e foco', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    const danger = button(page, 'Delete')
    await assertRatio(danger, TEXT, 'repouso')
    const background = () => danger.evaluate((el) => getComputedStyle(el).backgroundColor)
    const idle = await background()
    await danger.hover()
    await assertRatio(danger, TEXT, 'hover')
    assert.notEqual(await background(), idle, 'o hover muda o fundo')
    await danger.focus()
    await assertRatio(danger, TEXT, 'foco e hover')
  }))

test('busca: nome e host legíveis em todo resultado, com teclado e mouse', () => withAgent(app, {}, async (page) => {
  await page.locator('#console-search').focus()
  await page.keyboard.type('a')
  const options = page.getByRole('option')
  assert.equal(await options.count() >= 2, true, 'a busca traz mais de um resultado')
  const check = async (option, state) => {
    for (const part of await option.locator('span').all()) {
      await assertRatio(part, TEXT, `${await part.textContent()} (${state})`)
    }
  }
  assert.equal(await options.nth(0).getAttribute('aria-selected'), 'true')
  await check(options.nth(0), 'ativo')
  await check(options.nth(1), 'repouso')
  await options.nth(1).hover()
  assert.equal(await options.nth(1).getAttribute('aria-selected'), 'true')
  await check(options.nth(1), 'ativo com hover')
  await page.keyboard.press('ArrowUp')
  assert.equal(await options.nth(1).getAttribute('aria-selected'), 'false')
  await check(options.nth(1), 'hover sem estar ativo')
}))

test('campo de busca: borda visível contra o campo e a página', () => withAgent(app, {}, async (page) => {
  const field = page.locator('#console-search')
  for (const state of ['repouso', 'foco']) {
    if (state === 'foco') await field.focus()
    await assertRatio(field, CONTROL, `${state}, contra o campo`, 'borderTopColor')
    await assertRatio(field, CONTROL, `${state}, contra a página`, 'borderTopColor', 'parent')
  }
}))

for (const [locale, title] of [['en-US', 'Opening this host'], ['pt-BR', 'Abrindo este host']]) {
  test(`/host-auth tem título próprio em ${locale}`, () =>
    withPage(app, { session: fakeSession(), locale, network: { allow: ['analytics'] } }, async (page) => {
      await page.goto(`${app.origin}/host-auth`)
      await page.getByRole('heading', { level: 1 }).waitFor()
      assert.equal(await page.title(), `${title} · Brenon Cloud`)
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), title)
    }))
}

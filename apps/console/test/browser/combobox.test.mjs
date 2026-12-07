// BcCombobox pela busca real: papéis ARIA, teclado, largura da lista e alvos de toque.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { assertFocused, button, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const field = (page) => page.getByRole('combobox', { name: 'Search services' })
const list = (page) => page.getByRole('listbox')
const options = (page) => page.getByRole('option')
const width = async (locator) => (await locator.boundingBox()).width

async function search(page, text) {
  await field(page).focus()
  await page.keyboard.type(text)
  await list(page).waitFor()
}

/** A opção `index` é a única selecionada, e o campo aponta para ela. */
async function assertActive(page, index) {
  const selected = await options(page).evaluateAll((all) => all.map((el) => el.getAttribute('aria-selected')))
  assert.deepEqual(selected, selected.map((_, i) => String(i === index)))
  const id = await options(page).nth(index).getAttribute('id')
  assert.ok(id, 'a opção tem id')
  assert.equal(await field(page).getAttribute('aria-activedescendant'), id)
  await assertFocused(field(page), 'o foco fica no campo')
}

async function assertListClosed(page) {
  await list(page).waitFor({ state: 'detached' })
  assert.equal(await field(page).getAttribute('aria-expanded'), 'false')
  assert.equal(await field(page).getAttribute('aria-activedescendant'), null)
}

test('o campo anuncia a lista, e o nome dela muda com o texto', () => withAgent(app, {}, async (page) => {
  assert.equal(await field(page).getAttribute('aria-autocomplete'), 'list')
  await assertListClosed(page)
  await field(page).focus()
  await page.getByRole('listbox', { name: 'Recently used' }).waitFor()
  await page.keyboard.type('a')
  await page.getByRole('listbox', { name: 'Search results' }).waitFor()
  assert.equal(await field(page).getAttribute('aria-expanded'), 'true')
  assert.equal(await field(page).getAttribute('aria-controls'), await list(page).getAttribute('id'))
}))

test('setas dão a volta na lista, e digitar volta para a primeira opção', () => withAgent(app, {}, async (page) => {
  await search(page, 'a')
  const last = (await options(page).count()) - 1
  assert.equal(last >= 1, true, 'a busca traz mais de um resultado')
  await assertActive(page, 0)
  await page.keyboard.press('ArrowUp')
  await assertActive(page, last)
  await page.keyboard.press('ArrowDown')
  await assertActive(page, 0)
  await page.keyboard.press('ArrowDown')
  await assertActive(page, 1)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('a')
  await assertActive(page, 0)
}))

test('Enter abre a opção ativa, limpa o campo e fecha a lista', () => withAgent(app, {}, async (page) => {
  await search(page, 'a')
  await page.keyboard.press('ArrowDown')
  const name = await options(page).nth(1).locator('span').first().textContent()
  await page.keyboard.press('Enter')
  await page.waitForURL('**/services/*')
  await page.getByRole('heading', { level: 1, name }).waitFor()
  assert.equal(await field(page).inputValue(), '')
  await assertListClosed(page)
}))

test('Esc fecha a lista, depois limpa o texto; a seta reabre na primeira opção', () => withAgent(app, {}, async (page) => {
  await search(page, 'a')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await assertListClosed(page)
  assert.equal(await field(page).inputValue(), 'a')
  await page.keyboard.press('ArrowDown')
  await assertActive(page, 0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.equal(await field(page).inputValue(), '')
  await assertListClosed(page)
  await assertFocused(field(page), 'o foco fica no campo')
}))

test('na folha do celular, Esc fecha a lista, limpa o texto e só então fecha a folha', () =>
  withAgent(app, { width: 375 }, async (page) => {
    await button(page, 'Search services').click()
    await assertFocused(field(page))
    await page.keyboard.type('draw')
    await page.keyboard.press('Escape')
    await assertListClosed(page)
    assert.equal(await field(page).inputValue(), 'draw')
    await page.keyboard.press('Escape')
    assert.equal(await field(page).inputValue(), '')
    assert.equal(await button(page, 'Cancel').isVisible(), true, 'a folha continua aberta')
    await page.keyboard.press('Escape')
    await button(page, 'Cancel').waitFor({ state: 'detached' })
    await assertFocused(button(page, 'Search services'), 'o foco volta para o botão')
  }))

test('sem resultado: mostra o aviso, não aponta opção e Enter não navega', () => withAgent(app, {}, async (page) => {
  await search(page, 'zzzz')
  await list(page).getByText('No matches for this search.').waitFor()
  assert.equal(await options(page).count(), 0)
  assert.equal(await field(page).getAttribute('aria-activedescendant'), null)
  const before = page.url()
  for (const key of ['ArrowDown', 'ArrowUp', 'Enter']) await page.keyboard.press(key)
  assert.equal(page.url(), before)
  assert.equal(await field(page).inputValue(), 'zzzz')
}))

test('a lista tem 24rem no mínimo a partir de 640px e acompanha o campo no celular', async () => {
  for (const size of [640, 768, 1280]) {
    await withAgent(app, { width: size }, async (page) => {
      assert.equal(await page.locator('button[aria-controls="console-search"]').isVisible(), false, 'sem botão de folha')
      await search(page, 'a')
      if (size === 640) assert.equal(await width(field(page)) < 384, true, 'o campo é mais estreito que o mínimo')
      assert.equal(await width(list(page)), Math.max(await width(field(page)), 384), `${size}px`)
    })
  }
  for (const size of [375, 639]) {
    await withAgent(app, { width: size }, async (page) => {
      assert.equal(await field(page).isVisible(), false, 'o campo só aparece na folha')
      await button(page, 'Search services').click()
      await search(page, 'a')
      assert.equal(await width(list(page)), await width(field(page)), `${size}px`)
    })
  }
})

test('botão, campo, Cancelar e opções têm pelo menos 44px', () => withAgent(app, { width: 375 }, async (page) => {
  const assertTarget = async (locator, what) => {
    const box = await locator.boundingBox()
    assert.equal(box.width >= 44 && box.height >= 44, true, `${what}: ${box.width}x${box.height}`)
  }
  await assertTarget(button(page, 'Search services'), 'botão')
  await button(page, 'Search services').click()
  await search(page, 'a')
  await assertTarget(field(page), 'campo')
  await assertTarget(button(page, 'Cancel'), 'Cancelar')
  for (const option of await options(page).all()) await assertTarget(option, await option.textContent())
}))

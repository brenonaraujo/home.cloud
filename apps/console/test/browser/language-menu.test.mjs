// Idioma: menu de opção única por teclado, na topbar e na gaveta.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { assertFocused, button, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const trigger = (page, where = 'header') => page.locator(`${where} [aria-controls="console-language-menu"]`)
const menu = (page) => page.locator('#console-language-menu')
const options = (page) => page.getByRole('menuitemradio')
const checked = (page) => options(page).evaluateAll((all) => all.map((el) => el.getAttribute('aria-checked')))

async function openWith(page, key, where) {
  await trigger(page, where).focus()
  await page.keyboard.press(key)
  await menu(page).waitFor()
}

async function assertClosed(page, where) {
  await menu(page).waitFor({ state: 'detached' })
  await assertFocused(trigger(page, where), 'o foco volta ao botão')
  assert.equal(await trigger(page, where).getAttribute('aria-expanded'), 'false')
}

test('idioma: nomes do botão e do menu, setas, Home, End e Esc', () => withAgent(app, {}, async (page) => {
  assert.equal(await trigger(page).getAttribute('aria-haspopup'), 'menu')
  assert.equal(await button(page, 'Language: English').count(), 1)
  await openWith(page, 'ArrowDown')
  await page.getByRole('menu', { name: 'Choose language', exact: true }).waitFor()
  assert.equal(await trigger(page).getAttribute('aria-expanded'), 'true')
  assert.deepEqual(await checked(page), ['true', 'false'])
  await assertFocused(options(page).nth(0))
  for (const [key, index] of [['ArrowDown', 1], ['ArrowDown', 0], ['ArrowUp', 1], ['Home', 0], ['End', 1]]) {
    await page.keyboard.press(key)
    await assertFocused(options(page).nth(index), `${key} vai para ${index}`)
  }
  await page.keyboard.press('Escape')
  await assertClosed(page)
  assert.equal(await button(page, 'Language: English').count(), 1, 'Esc não troca o idioma')
  await openWith(page, 'ArrowUp')
  await assertFocused(options(page).nth(1), 'seta para cima abre no último')
}))

for (const key of ['Enter', 'Space']) {
  test(`idioma: ${key} escolhe, marca, guarda e devolve o foco`, () => withAgent(app, {}, async (page) => {
    await openWith(page, key)
    await page.keyboard.press('End')
    await assertFocused(options(page).nth(1))
    await page.keyboard.press(key)
    await assertClosed(page)
    await button(page, 'Idioma: Português').waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('preferred-language')), 'pt')
    assert.match(await page.locator('html').getAttribute('lang'), /^pt/)
    await openWith(page, key)
    assert.deepEqual(await checked(page), ['false', 'true'])
  }))
}

test('idioma: clique escolhe e devolve o foco; clique fora só fecha', () => withAgent(app, {}, async (page) => {
  await trigger(page).click()
  await options(page).nth(1).click()
  await assertClosed(page)
  await button(page, 'Idioma: Português').waitFor()
  await trigger(page).click()
  await menu(page).waitFor()
  await page.mouse.click(700, 790)
  await menu(page).waitFor({ state: 'detached' })
  assert.equal(await button(page, 'Idioma: Português').count(), 1)
}))

async function assertPlace(page, where, below) {
  const from = await trigger(page, where).boundingBox()
  const list = await menu(page).boundingBox()
  const gap = below ? list.y - from.y - from.height : from.y - list.y - list.height
  assert.equal(list.width, 160)
  assert.equal(Math.round(gap), 8, 'a 8px do botão')
  assert.equal(list.y >= 0 && list.y + list.height <= 812, true, 'dentro da tela')
  for (const option of await options(page).all()) assert.equal((await option.boundingBox()).height >= 44, true)
}

/** Distância de cada lado do menu ao mesmo lado de `box`; negativa quando o menu passa dele. */
const insets = (list, box) => ({
  left: list.x - box.x,
  top: list.y - box.y,
  right: box.x + box.width - list.x - list.width,
  bottom: box.y + box.height - list.y - list.height
})

async function assertInside(page, name, box) {
  const sides = insets(await menu(page).boundingBox(), box)
  for (const [side, inset] of Object.entries(sides)) assert.equal(inset >= 0, true, `${name}, ${side}: ${inset}px`)
}

for (const width of [1024, 1280]) {
  test(`idioma na topbar a ${width}px abre para baixo, alinhado à direita do botão`, () =>
    withAgent(app, { width }, async (page) => {
      await openWith(page, 'Enter')
      await assertPlace(page, 'header', true)
      const { right } = insets(await menu(page).boundingBox(), await trigger(page).boundingBox())
      assert.equal(Math.abs(right) < 0.5, true, `bordas direitas a ${right}px`)
    }))
}

async function openDrawer(page) {
  await button(page, 'Open menu').click()
  await assertFocused(page.locator('aside a').first())
  // O foco chega antes do fim da transição: sem esperar, a medida sai com a gaveta ainda fora da tela.
  await page.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().x === 0)
}

async function choosePortuguese(page) {
  await openWith(page, 'Enter', 'aside')
  await assertFocused(options(page).nth(0))
  await page.keyboard.press('End')
  await assertFocused(options(page).nth(1))
  await page.keyboard.press('Enter')
  await assertClosed(page, 'aside')
  await button(page, 'Idioma: Português').waitFor()
}

for (const width of [320, 375, 768]) {
  for (const language of ['inglês', 'português']) {
    test(`idioma na gaveta a ${width}px, em ${language}: abre para cima e cabe na tela e na gaveta`, () =>
      withAgent(app, { width }, async (page) => {
        await openDrawer(page)
        if (language === 'português') await choosePortuguese(page)
        await openWith(page, 'Enter', 'aside')
        await assertPlace(page, 'aside', false)
        await assertInside(page, 'tela', { x: 0, y: 0, ...page.viewportSize() })
        await assertInside(page, 'gaveta', await page.locator('aside').boundingBox())
      }))
  }

  test(`idioma na gaveta a ${width}px: escolher não fecha a gaveta`, () => withAgent(app, { width }, async (page) => {
    await openDrawer(page)
    await choosePortuguese(page)
    assert.equal(await page.locator('header').first().evaluate((el) => Boolean(el.closest('[inert]'))), true, 'a gaveta continua aberta')
  }))
}

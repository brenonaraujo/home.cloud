// Atalho da busca com a gaveta, o diálogo de exclusão e o dock abertos.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { assertFocused, button, isFocused, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const field = (page) => page.locator('#console-search')
const list = (page) => page.locator('#console-search-list')
const dialog = (page) => page.getByRole('dialog', { name: 'Delete this instance?' })
const dock = (page) => page.getByRole('dialog', { name: 'Your agent' })

async function openDrawer(page) {
  await button(page, 'Open menu').press('Enter')
  await assertFocused(page.locator('aside a').first())
}

async function assertSearchOpen(page) {
  await assertFocused(field(page), 'o campo recebe o foco')
  await list(page).waitFor()
  await page.locator('[aria-label="Close menu"]').waitFor({ state: 'detached' })
  // Depois da animação da gaveta, nada pode ter puxado o foco de volta.
  await page.waitForTimeout(300)
  assert.equal(await isFocused(field(page)), true, 'o foco continua no campo')
}

for (const width of [375, 768, 1023]) {
  for (const shortcut of ['Control+k', 'Meta+k']) {
    test(`gaveta a ${width}px: ${shortcut}, draw e Enter abrem o serviço`, () =>
      withAgent(app, { width }, async (page) => {
        await openDrawer(page)
        await page.keyboard.press(shortcut)
        await page.keyboard.type('draw')
        await page.keyboard.press('Enter')
        await page.waitForURL('**/services/draw')
        await page.locator('[aria-label="Close menu"]').waitFor({ state: 'detached' })
      }))
  }

  test(`gaveta a ${width}px: o atalho fecha a gaveta e Esc fecha a busca`, () =>
    withAgent(app, { width }, async (page) => {
      await openDrawer(page)
      await page.keyboard.press('Control+k')
      await assertSearchOpen(page)
      await page.keyboard.press('Escape')
      await list(page).waitFor({ state: 'detached' })
      await assertFocused(width < 640 ? button(page, 'Search services') : field(page), 'o foco fica num controle visível')
      await openDrawer(page)
      await page.keyboard.press('Escape')
      await assertFocused(button(page, 'Open menu'), 'a gaveta volta a devolver o foco')
    }))
}

test('gaveta sobre o dock: o atalho leva o foco para a busca', () => withAgent(app, { width: 768 }, async (page) => {
  await button(page, 'Open the agent').click()
  await dock(page).waitFor()
  await openDrawer(page)
  await page.keyboard.press('Control+k')
  await assertSearchOpen(page)
}))

for (const width of [375, 768, 1280]) {
  test(`diálogo a ${width}px: o atalho não abre a busca nem tira o foco, e Esc fecha`, () =>
    withAgent(app, { path: '/hermes', width }, async (page) => {
      await button(page, 'Delete').press('Enter')
      const confirm = dialog(page).getByRole('textbox')
      await assertFocused(confirm)
      await page.evaluate(() => addEventListener('keydown', (event) => { window.prevented = event.defaultPrevented }))
      for (const shortcut of ['Control+k', 'Meta+k']) {
        await page.keyboard.press(shortcut)
        assert.equal(await page.evaluate(() => window.prevented), true, `${shortcut} não chega ao navegador`)
        await page.waitForTimeout(100)
        assert.equal(await isFocused(confirm), true, `${shortcut} mantém o foco no diálogo`)
        assert.equal(await list(page).count(), 0, 'a busca não abre')
      }
      await page.keyboard.press('Escape')
      await dialog(page).waitFor({ state: 'detached' })
      await assertFocused(button(page, 'Delete'))
    }))

  test(`dock a ${width}px: o atalho abre a busca e o dock continua aberto`, () =>
    withAgent(app, { path: '/hermes', width }, async (page) => {
      await button(page, 'Chat with the agent').press('Enter')
      await assertFocused(dock(page).getByRole('button', { name: 'Close' }))
      await page.keyboard.press('Control+k')
      await assertSearchOpen(page)
      await page.keyboard.press('Escape')
      await list(page).waitFor({ state: 'detached' })
      assert.equal(await dock(page).isVisible(), true, 'Esc fecha só a busca')
    }))
}

test('diálogo: Esc fecha e devolve o foco mesmo se o foco escapou para a busca', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    await button(page, 'Delete').press('Enter')
    await assertFocused(dialog(page).getByRole('textbox'))
    await field(page).evaluate((el) => el.focus())
    await page.keyboard.press('Escape')
    await dialog(page).waitFor({ state: 'detached' })
    await assertFocused(button(page, 'Delete'))
  }))

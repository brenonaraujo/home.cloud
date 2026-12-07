// Dock do agente: preso no teclado, livre no mouse, e o terminal nunca recarrega.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { assertFocused, button, isFocused, slowFrame, walk, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const DOCK = 'div:has(> [role="dialog"][aria-label="Your agent"])'
const panel = (page) => page.getByRole('dialog', { name: 'Your agent' })
const close = (page) => panel(page).getByRole('button', { name: 'Close' })
const chat = (page) => button(page, 'Chat with the agent')
// O nome muda com o estado; aberto, "Close" também é o botão do cabeçalho, que vem antes.
const fab = (page) => page.getByRole('button', { name: /^(Open the agent|Close)$/ }).last()
const field = (page) => page.frameLocator('iframe').getByLabel('terminal')

async function openWith(page, opener) {
  await opener.focus()
  await page.keyboard.press('Enter')
  await assertFocused(close(page), 'o foco entra no cabeçalho')
}

async function assertCircles(page) {
  for (const key of ['Tab', 'Shift+Tab']) {
    const stops = await walk(page, key, 9, DOCK)
    assert.deepEqual(stops.filter((stop) => !stop.inside), [], `${key} saiu do dock`)
    const names = new Set(stops.map((stop) => stop.name))
    assert.equal(names.has('IFRAME'), true, `${key} passa pelo terminal`)
    assert.equal(names.size >= 3, true, `${key} circula: ${[...names]}`)
  }
}

for (const width of [375, 768, 1280]) {
  test(`dock a ${width}px: Tab e Shift+Tab circulam entre cabeçalho, terminal e botão flutuante`, () =>
    withAgent(app, { path: '/hermes', width }, async (page) => {
      await openWith(page, fab(page))
      await field(page).waitFor()
      await assertCircles(page)
    }))

  test(`dock a ${width}px: Esc fecha e o foco volta a quem abriu`, () =>
    withAgent(app, { path: '/hermes', width }, async (page) => {
      for (const opener of [chat(page), fab(page)]) {
        await openWith(page, opener)
        await page.keyboard.press('Escape')
        await panel(page).waitFor({ state: 'detached' })
        await assertFocused(opener, 'fechado pelo cabeçalho')
        await openWith(page, opener)
        await fab(page).focus()
        await page.keyboard.press('Escape')
        await panel(page).waitFor({ state: 'detached' })
        await assertFocused(opener, 'fechado pelo botão flutuante')
      }
    }))
}

test('dock com o terminal lento: o foco demora a entrar no iframe e continua preso', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    await openWith(page, fab(page))
    await field(page).waitFor()
    await slowFrame(page, 6)
    await assertCircles(page)
  }))

test('dock: se quem abriu sumiu, o foco vai para o botão flutuante', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    await openWith(page, chat(page))
    await page.getByRole('link', { name: 'All services' }).first().click()
    await page.waitForURL('**/services')
    await close(page).click()
    await assertFocused(fab(page))
  }))

test('dock: fechar e reabrir mantém o mesmo terminal, sem recarregar', () =>
  withAgent(app, { path: '/hermes' }, async (page, { terminal }) => {
    await openWith(page, chat(page))
    await field(page).fill('session')
    for (const opener of [chat(page), fab(page)]) {
      await close(page).focus()
      await page.keyboard.press('Escape')
      await assertFocused(chat(page))
      await openWith(page, opener)
      await close(page).click()
      await openWith(page, chat(page))
    }
    assert.equal(await field(page).inputValue(), 'session')
    assert.equal(terminal.loads, 1)
  }))

test('dock: dentro do terminal, Esc é do terminal', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    await openWith(page, chat(page))
    await field(page).click()
    await assertFocused(page.locator('iframe'))
    await page.keyboard.press('Escape')
    assert.equal(await panel(page).isVisible(), true)
    assert.equal(await isFocused(page.locator('iframe')), true)
    // Às vezes o Chrome entrega a tecla ao elemento iframe, no documento do console.
    await page.locator('iframe').dispatchEvent('keydown', { key: 'Escape', bubbles: true })
    assert.equal(await panel(page).isVisible(), true, 'tecla com alvo no iframe')
  }))

test('dock aberto não atrapalha quem usa a página com o mouse', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    await openWith(page, fab(page))
    await button(page, 'Account menu').click()
    await page.keyboard.press('Escape')
    await assertFocused(button(page, 'Account menu'), 'Esc fecha o menu da página')
    assert.equal(await panel(page).isVisible(), true, 'e o dock continua aberto')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await isFocused(page.getByRole('link', { name: 'Notifications' })), true, 'Tab segue na página')
  }))

test('dock e diálogo abertos: só o diálogo responde a Tab e Esc', () =>
  withAgent(app, { path: '/hermes' }, async (page) => {
    const dialog = page.getByRole('dialog', { name: 'Delete this instance?' })
    await openWith(page, fab(page))
    // A página fica atrás do dock nesta largura: o clique parte do próprio botão.
    await button(page, 'Delete').evaluate((el) => { el.focus(); el.click() })
    await assertFocused(dialog.getByRole('textbox'), 'o foco entra no diálogo')
    for (const key of ['Tab', 'Shift+Tab']) {
      const stops = await walk(page, key, 5, '[aria-labelledby="hermes-destroy-title"]')
      assert.deepEqual(stops.filter((stop) => !stop.inside), [], `${key} saiu do diálogo`)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await assertFocused(button(page, 'Delete'), 'o foco volta a quem abriu o diálogo')
    assert.equal(await panel(page).isVisible(), true, 'o dock continua aberto')
    await close(page).focus()
    await page.keyboard.press('Escape')
    await panel(page).waitFor({ state: 'detached' })
  }))

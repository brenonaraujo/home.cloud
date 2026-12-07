// Menu lateral: gaveta com foco preso abaixo de 1024px, barra fixa a partir daí.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { assertFocused, button, walk, withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const ASIDE = 'aside'
const DRAWER = 'div:has(> aside)'
const menu = (page) => button(page, 'Open menu')
const home = (page) => page.locator('aside a').first()
const backdrop = (page) => button(page, 'Close menu')
const outside = (stops) => stops.filter((stop) => !stop.inside)

/** Pergunta à árvore de acessibilidade do Chrome, que respeita `inert`. */
async function isExposed(page, role) {
  const client = await page.context().newCDPSession(page)
  const { nodes } = await client.send('Accessibility.getFullAXTree')
  await client.detach()
  return nodes.some((node) => !node.ignored && node.role?.value === role)
}

async function openMenu(page) {
  await menu(page).focus()
  await page.keyboard.press('Enter')
  await assertFocused(home(page), 'o foco entra na gaveta')
}

async function assertClosed(page, how) {
  await backdrop(page).waitFor({ state: 'detached' })
  await assertFocused(menu(page), `${how}: o foco volta ao botão de menu`)
}

for (const width of [375, 768]) {
  test(`gaveta fechada a ${width}px: nenhum item recebe Tab nem aparece para leitor de tela`, () =>
    withAgent(app, { width }, async (page) => {
      const stops = await walk(page, 'Tab', 30, ASIDE)
      assert.deepEqual(stops.filter((stop) => stop.inside), [])
      assert.equal(await isExposed(page, 'navigation'), false)
      await openMenu(page)
      assert.equal(await isExposed(page, 'navigation'), true)
      assert.equal(await isExposed(page, 'banner'), false, 'a página atrás sai da leitura')
      await page.keyboard.press('Escape')
      await assertClosed(page, 'Esc')
      const back = await walk(page, 'Shift+Tab', 10, ASIDE)
      assert.deepEqual(back.filter((stop) => stop.inside), [], 'depois de abrir e fechar')
    }))

  test(`gaveta aberta a ${width}px: o foco fica preso nos dois sentidos`, () =>
    withAgent(app, { width }, async (page) => {
      await openMenu(page)
      const count = await page.locator(`${DRAWER} :is(a, button)`).count()
      for (const key of ['Tab', 'Shift+Tab']) {
        const stops = await walk(page, key, count + 2, DRAWER)
        assert.deepEqual(outside(stops), [], `${key} saiu da gaveta`)
        assert.equal(new Set(stops.map((stop) => stop.name)).size > 5, true, 'passa pelos itens')
      }
    }))

  test(`gaveta a ${width}px: Esc, fundo e navegação fecham e devolvem o foco`, () =>
    withAgent(app, { width }, async (page) => {
      await openMenu(page)
      await page.keyboard.press('Escape')
      await assertClosed(page, 'Esc')
      await openMenu(page)
      await page.mouse.click(width - 10, 500)
      await assertClosed(page, 'fundo')
      await openMenu(page)
      await page.locator('aside').getByRole('link', { name: 'All services' }).press('Enter')
      await page.waitForURL('**/services')
      await assertClosed(page, 'navegação')
    }))
}

test('gaveta: com o idioma aberto, Esc fecha só o menu e Tab não escapa', () =>
  withAgent(app, { width: 375 }, async (page) => {
    const language = page.locator('aside').getByRole('button', { name: /^Language/ })
    const list = page.getByRole('menu', { name: 'Choose language' })
    await openMenu(page)
    await language.press('Enter')
    await list.waitFor()
    await page.keyboard.press('Escape')
    await list.waitFor({ state: 'detached' })
    await assertFocused(language)
    assert.equal(await backdrop(page).isVisible(), true, 'a gaveta continua aberta')
    await language.press('Enter')
    await list.waitFor()
    assert.deepEqual(outside(await walk(page, 'Tab', 3, DRAWER)), [])
  }))

test('gaveta aberta com o dock aberto: só a gaveta responde, e o foco volta ao botão de menu', () =>
  withAgent(app, { width: 768 }, async (page) => {
    await button(page, 'Open the agent').click()
    await page.getByRole('dialog', { name: 'Your agent' }).waitFor()
    await menu(page).click()
    await assertFocused(home(page))
    assert.deepEqual(outside(await walk(page, 'Shift+Tab', 3, DRAWER)), [])
    await page.keyboard.press('Escape')
    await assertClosed(page, 'Esc')
    assert.equal(await page.getByRole('dialog', { name: 'Your agent' }).isVisible(), true)
  }))

// O Safari não foca botão no clique: quem abriu precisa ser lembrado mesmo assim.
test('gaveta: o foco volta ao botão de menu mesmo se o clique não o focou', () =>
  withAgent(app, { width: 375 }, async (page) => {
    await menu(page).evaluate((el) => el.addEventListener('mousedown', (event) => event.preventDefault()))
    await menu(page).click()
    await assertFocused(home(page))
    await page.keyboard.press('Escape')
    await assertClosed(page, 'Esc')
  }))

test('a 1024px a barra é fixa, recebe Tab e não prende o foco', () =>
  withAgent(app, { width: 1024 }, async (page) => {
    await home(page).focus()
    const count = await page.locator('aside :is(a, button)').count()
    const stops = await walk(page, 'Tab', count + 2, ASIDE)
    assert.equal(stops[0].inside, true)
    assert.equal(stops.at(-1).inside, false, 'o Tab segue para a página')
  }))

test('passar para 1024px com a gaveta aberta fecha a gaveta', () =>
  withAgent(app, { width: 768 }, async (page) => {
    await openMenu(page)
    await page.setViewportSize({ width: 1024, height: 812 })
    // Pelo atributo: nesta largura o CSS já esconde o fundo antes de a gaveta fechar.
    await page.locator('[aria-label="Close menu"]').waitFor({ state: 'detached' })
    assert.equal(await page.locator('aside').getByRole('link', { name: 'All services' }).isVisible(), true)
    await page.locator('main a').first().focus()
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('main'))), true, 'a página volta a receber foco')
    await page.setViewportSize({ width: 768, height: 812 })
    assert.equal(await backdrop(page).count(), 0, 'e não reabre ao voltar')
  }))

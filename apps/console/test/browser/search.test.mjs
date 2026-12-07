import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const signedIn = (options, run) =>
  withPage(app, { network: { allow: SIGNED_IN }, session: fakeSession(), ...options }, async (page) => {
    await page.goto(`${app.origin}/`)
    await page.getByRole('main').waitFor()
    await run(page)
  })

const trigger = (page) => page.locator('button[aria-controls="console-search"]')
const cancel = (page) => page.getByRole('button', { name: 'Cancel' })
const field = (page) => page.locator('#console-search')
const isFocused = (locator) => locator.evaluate((el) => el === document.activeElement)

const OPEN = {
  clique: (page) => trigger(page).click(),
  toque: (page) => trigger(page).tap(),
  Enter: async (page) => {
    await trigger(page).focus()
    await page.keyboard.press('Enter')
  }
}

async function assertOpen(page) {
  await cancel(page).waitFor()
  assert.equal(await field(page).isVisible(), true)
  assert.equal(await isFocused(field(page)), true, 'o campo recebe o foco')
}

async function assertClosed(page, { focusBack }) {
  await trigger(page).waitFor()
  assert.equal(await field(page).isVisible(), false)
  assert.equal(await isFocused(trigger(page)), focusBack, 'foco no botão')
}

for (const width of [375, 600]) {
  const phone = { viewport: { width, height: 812 }, hasTouch: true }

  for (const [how, openSearch] of Object.entries(OPEN)) {
    test(`busca a ${width}px abre com ${how} e recebe o foco`, () => signedIn(phone, async (page) => {
      await openSearch(page)
      await assertOpen(page)
    }))
  }

  test(`busca a ${width}px fecha com Esc, Cancelar e clique fora`, () => signedIn(phone, async (page) => {
    await OPEN.clique(page)
    await assertOpen(page)
    await page.keyboard.press('Escape')
    await assertClosed(page, { focusBack: true })

    await OPEN.clique(page)
    await cancel(page).click()
    await assertClosed(page, { focusBack: true })

    await OPEN.clique(page)
    await assertOpen(page)
    await page.mouse.click(4, 600)
    await assertClosed(page, { focusBack: false })
  }))
}

test('busca no celular acha um serviço e navega', () => signedIn({ hasTouch: true }, async (page) => {
  await OPEN.toque(page)
  await page.keyboard.type('draw')
  await page.getByRole('option').first().click()
  await page.waitForURL('**/services/*')
  assert.equal(await field(page).isVisible(), false)
}))

test('atalho de teclado abre a busca no celular', () => signedIn({}, async (page) => {
  await page.keyboard.press('Control+k')
  await assertOpen(page)
}))

test('no desktop a busca segue igual', () => signedIn({ viewport: { width: 1280, height: 800 } }, async (page) => {
  const list = page.locator('#console-search-list')
  await page.keyboard.press('Control+k')
  await list.waitFor()
  assert.equal(await isFocused(field(page)), true)
  await page.keyboard.press('Escape')
  await list.waitFor({ state: 'detached' })
  assert.equal(await isFocused(field(page)), true, 'Esc mantém o foco no campo')
  await page.keyboard.press('Control+k')
  await list.waitFor()
  await page.mouse.click(1270, 700)
  await list.waitFor({ state: 'detached' })
}))

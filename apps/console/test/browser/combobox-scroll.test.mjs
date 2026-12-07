// BcCombobox com mais opções do que cabem: a lista acompanha as setas, e o mouse não a rola (#69).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const TOTAL = 8
const LAST = TOTAL - 1
const ORDER = Array.from({ length: TOTAL }, (_, index) => index)
const SERVICES = ORDER.map((index) => ({
  id: `sample-${index}`, name: `Sample ${index}`, url: `https://sample-${index}.example.test`, groups: ['*']
}))

const list = (page) => page.getByRole('listbox')
const options = (page) => page.getByRole('option')
const scrollTop = (page) => list(page).evaluate((el) => el.scrollTop)

/** Abre a busca com 8 resultados e a lista no começo. */
function withResults({ height = 812 }, run) {
  const setup = {
    network: { allow: SIGNED_IN, catalog: () => json({ services: SERVICES }) },
    session: fakeSession(),
    viewport: { width: 1280, height },
    reducedMotion: 'reduce'
  }
  return withPage(app, setup, async (page) => {
    await page.goto(`${app.origin}/`)
    await page.getByRole('main').waitFor()
    await page.locator('#console-search').focus()
    await page.keyboard.type('sampl')
    await options(page).nth(LAST).waitFor()
    assert.equal(await options(page).count(), TOTAL)
    assert.equal(await list(page).evaluate((el) => el.scrollHeight > el.clientHeight), true, 'a lista não cabe inteira')
    await run(page)
  })
}

async function assertSelected(page, index) {
  const selected = await options(page).evaluateAll((all) => all.map((el) => el.getAttribute('aria-selected')))
  assert.deepEqual(selected, ORDER.map((i) => String(i === index)))
}

/** Altura da opção, quanto dela aparece na área visível da lista e o centro dessa parte. */
const visiblePart = (page, index) => options(page).nth(index).evaluate((el) => {
  const box = el.getBoundingClientRect()
  const area = el.parentElement
  const start = area.getBoundingClientRect().top + area.clientTop
  const top = Math.max(box.top, start)
  const bottom = Math.min(box.bottom, start + area.clientHeight)
  return { height: box.height, shown: bottom - top, x: box.left + box.width / 2, y: (top + bottom) / 2 }
})

/** A opção está selecionada e inteira dentro da área visível da lista. */
async function assertInView(page, index) {
  await assertSelected(page, index)
  const { height, shown } = await visiblePart(page, index)
  assert.equal(shown > height - 0.5, true, `opção ${index + 1}: ${shown}px visíveis de ${height}px`)
}

/** O navegador pode avisar o mouse parado um pouco depois de a lista rolar. */
const settle = (page) => page.waitForTimeout(150)

/** Move o mouse para a parte visível. `hover()` do Playwright rolaria a lista. */
async function moveTo(page, index) {
  const { x, y } = await visiblePart(page, index)
  await page.mouse.move(x, y)
  await settle(page)
}

/** Uma volta completa para baixo e outra para cima, conferindo a cada tecla. */
async function walkAround(page, start, check) {
  for (const [key, step] of [['ArrowDown', 1], ['ArrowUp', LAST]]) {
    for (let i = 1; i <= TOTAL; i += 1) {
      await page.keyboard.press(key)
      await check((start + i * step) % TOTAL)
    }
  }
}

test('seta para baixo: da primeira à oitava, a opção selecionada fica inteira na lista', () =>
  withResults({}, async (page) => {
    await assertInView(page, 0)
    for (const index of ORDER.slice(1)) {
      await page.keyboard.press('ArrowDown')
      await assertInView(page, index)
    }
  }))

test('a volta mostra a oitava com seta para cima e a primeira com seta para baixo', () =>
  withResults({}, async (page) => {
    await page.keyboard.press('ArrowUp')
    await assertInView(page, LAST)
    await page.keyboard.press('ArrowDown')
    await assertInView(page, 0)
    await walkAround(page, 0, (index) => assertInView(page, index))
  }))

test('digitar com a lista rolada volta para a primeira opção, visível', () => withResults({}, async (page) => {
  await page.keyboard.press('ArrowUp')
  assert.equal(await scrollTop(page) > 0, true, 'a lista rolou')
  await page.keyboard.type('e')
  assert.equal(await options(page).count(), TOTAL)
  await assertInView(page, 0)
}))

test('mover o mouse muda a seleção e não rola a lista, nem na opção cortada', () => withResults({}, async (page) => {
  const hoverAll = async (order, cut) => {
    const before = await scrollTop(page)
    const { height, shown } = await visiblePart(page, cut)
    assert.equal(shown > 0 && shown < height, true, `opção ${cut + 1} cortada: ${shown}px de ${height}px`)
    for (const index of order) {
      await moveTo(page, index)
      await assertSelected(page, index)
      assert.equal(await scrollTop(page), before, `mouse na opção ${index + 1}`)
    }
  }
  await hoverAll(ORDER, LAST)
  await list(page).evaluate((el) => { el.scrollTop = el.scrollHeight })
  await hoverAll([...ORDER].reverse(), 0)
}))

test('com o mouse parado sobre a lista, as setas passam pelas 8 opções em ordem', () =>
  withResults({}, async (page) => {
    await moveTo(page, 3)
    await assertSelected(page, 3)
    await walkAround(page, 3, async (index) => {
      await settle(page)
      await assertInView(page, index)
    })
  }))

test('em janela mais baixa que a lista, as setas só rolam a lista', () => withResults({ height: 300 }, async (page) => {
  const scrolled = () => page.evaluate(() => [...document.querySelectorAll('*')]
    .filter((el) => el.scrollTop && el.getAttribute('role') !== 'listbox')
    .map((el) => el.id || el.tagName))
  const box = await list(page).boundingBox()
  assert.equal(box.y + box.height > 300, true, 'a lista passa do fim da janela')
  await walkAround(page, 0, async (index) => {
    await assertInView(page, index)
    assert.deepEqual(await scrolled(), [], `opção ${index + 1}`)
  })
}))

// Borda do BcPanel como o navegador a desenha: a cor muda com o tom, a espessura não.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp } from './harness.mjs'
import { withAgent } from './shell.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const PANELS = {
  'de perigo': {
    find: (main) => main.locator('section').filter({ has: main.page().getByRole('heading', { name: 'Danger zone', exact: true }) }),
    color: 'rgba(239, 68, 68, 0.4)'
  },
  'sem tom': { find: (main) => main.locator('article'), color: 'rgba(255, 255, 255, 0.1)' }
}

const borders = (locator) => locator.evaluate((el) => {
  const style = getComputedStyle(el)
  return Object.fromEntries(['Top', 'Right', 'Bottom', 'Left'].map((side) =>
    [side, `${style[`border${side}Width`]} ${style[`border${side}Style`]} ${style[`border${side}Color`]}`]))
})

for (const [name, { find, color }] of Object.entries(PANELS)) {
  test(`painel ${name}: borda de 1px em ${color} nos quatro lados`, () =>
    withAgent(app, { path: '/hermes' }, async (page) => {
      const side = `1px solid ${color}`
      assert.deepEqual(await borders(find(page.getByRole('main'))), { Top: side, Right: side, Bottom: side, Left: side })
    }))
}

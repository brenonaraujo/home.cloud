// Catálogo vivo: item com url fora de https não vira link clicável (#89).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, SIGNED_IN } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const GOOD = 'https://good.example.test'
const SERVICES = [
  { id: 'good', name: 'Good App', url: GOOD, groups: ['*'] },
  { id: 'plain', name: 'Plain App', url: 'http://plain.example.test', groups: ['*'] },
  { id: 'script', name: 'Script App', url: 'javascript:alert(1)', groups: ['*'] },
  { id: 'data', name: 'Data App', launchUrl: 'data:text/html,<p>x</p>', groups: ['*'] },
  { id: 'relative', name: 'Relative App', url: '/services/good', groups: ['*'] }
]

test('só o item https aparece e abre; os outros não viram link', () => {
  const options = {
    network: { allow: SIGNED_IN, catalog: () => json({ services: SERVICES }) },
    session: fakeSession(),
    viewport: { width: 1280, height: 812 }
  }
  return withPage(app, options, async (page) => {
    await page.goto(`${app.origin}/`)
    await page.getByRole('heading', { name: 'Good App' }).waitFor()
    const hrefs = await page.locator('a[href]').evaluateAll((all) => all.map((el) => el.getAttribute('href')))
    assert.equal(hrefs.includes(GOOD), true, 'o item https abre')
    for (const href of hrefs) {
      const outward = new URL(href, app.origin).origin !== app.origin
      assert.equal(!outward || href.startsWith('https:'), true, `href fora de https: ${href}`)
    }
    for (const name of ['Plain App', 'Script App', 'Data App', 'Relative App']) {
      assert.equal(await page.getByText(name).count(), 0, `${name} não aparece`)
    }
  })
})

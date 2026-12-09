// Dados locais ao sair e destino da autorização de site.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, withPage } from './harness.mjs'
import { fakeSession, json, SIGN_OUT, SIGNED_IN, withCredentials } from './network.mjs'

let app
before(async () => { app = await startApp() })
after(() => app?.stop())

const EMAIL = 'member@example.test'
const CUSTOMER = 'cus_fake_81'
const SITES = ['siteSession', 'agentSite', 'otherSite']
const ALLOW = [...SIGNED_IN, ...SIGN_OUT, ...SITES, 'discovery']
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const open = (network, run) => withPage(app, {
  network: { allow: ALLOW, ...network }, session: fakeSession(), viewport: { width: 1280, height: 800 }
}, run)

async function savedEntries(page) {
  const { origins } = await page.context().storageState()
  return origins.find((o) => o.origin === app.origin)?.localStorage || []
}

const personal = (entries) => entries.filter(({ name, value }) =>
  [name, value].some((text) => text.includes(EMAIL) || text.includes(CUSTOMER) || text.includes('"plan"')))

test('depois de sair, nenhuma chave guarda e-mail, plano ou customerId', () => open({
  billing: () => json({ plan: 'pro', status: 'active', customerId: CUSTOMER })
}, async (page) => {
  await page.goto(`${app.origin}/account`)
  await page.locator('#console-main').waitFor()
  while (!(await savedEntries(page)).some(({ name }) => name === `brenon-console-plan:${EMAIL}`)) await sleep(20)
  await page.evaluate((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ favorites: ['draw'] }))
  }, `brenon-console:${EMAIL}`)
  assert.equal(personal(await savedEntries(page)).length, 2, 'plano e preferências antes de sair')

  await page.locator('[aria-controls="console-session-menu"]').click()
  await page.locator('#console-session-menu button').click({ noWaitAfter: true })
  await page.waitForURL('https://auth.brenon.cloud/**')
  assert.deepEqual(personal(await savedEntries(page)), [])
}))

const grant = (hostname) => ({ siteSession: () => withCredentials(json({ ok: true, hostname }), app.origin) })

test('com outro host na URL, o destino é o hostname da resposta', () => open(grant('agent-x.brenon.cloud'), async (page, net) => {
  await page.goto(`${app.origin}/host-auth?host=outro.example`)
  await page.waitForURL('https://agent-x.brenon.cloud/')
  assert.equal(net.count('siteSession'), 1)
  assert.equal(net.count('otherSite'), 0)
}))

for (const hostname of ['outro.example', 'x.brenon.cloud.outro.example', 'u@agent-x.brenon.cloud', '']) {
  test(`resposta com hostname ${JSON.stringify(hostname)} é recusada sem navegar`, () => open(grant(hostname), async (page, net) => {
    await page.goto(`${app.origin}/host-auth?host=agent-x.brenon.cloud`)
    await page.getByText('This page is private.').waitFor()
    await sleep(300)
    assert.ok(page.url().startsWith(`${app.origin}/host-auth`))
    assert.equal(net.count('agentSite') + net.count('otherSite'), 0)
  }))
}

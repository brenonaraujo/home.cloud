// Links externos: só https vira href ou src (#89).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { safeLink } from '../src/config/safe-link.mjs'
import { normalizeCatalogService } from '../src/config/console-acl.mjs'
import { serviceDetails } from '../src/config/console-service-details.mjs'
import { hermesTuiUrl } from '../src/api/hermesApi.js'
import { hermesDashboardChatUrl, hermesDashboardUrl } from '../src/api/hermesSessions.js'

const ACCEPTED = ['https://draw.brenon.cloud', 'https://agent-x.brenon.cloud/hermes?a=1#b', 'HTTPS://X.BRENON.CLOUD/']
const REFUSED = {
  'http:': 'http://draw.brenon.cloud',
  'javascript:': 'javascript:alert(1)',
  'javascript: com espaço e maiúsculas': '  JavaScript:void(0)',
  'data:': 'data:text/html,<p>x</p>',
  'relativo': '/services/draw',
  'sem esquema': '//draw.brenon.cloud',
  'vazio': '',
  'só espaço': '   ',
  'inválido': 'https://',
  'lixo': 'not a url',
  'não texto': { href: 'https://x.brenon.cloud' }
}

describe('safeLink', () => {
  for (const url of ACCEPTED) {
    it(`aceita ${url}`, () => assert.equal(safeLink(url), url))
  }
  it('devolve o valor sem espaços nas pontas', () => {
    assert.equal(safeLink('  https://draw.brenon.cloud  '), 'https://draw.brenon.cloud')
  })
  for (const [name, value] of Object.entries(REFUSED)) {
    it(`recusa ${name}`, () => assert.equal(safeLink(value), ''))
  }
  it('recusa null e undefined', () => {
    assert.equal(safeLink(null), '')
    assert.equal(safeLink(undefined), '')
  })
})

describe('catálogo: a entrada aplica a regra', () => {
  const row = (over) => normalizeCatalogService({ id: 'draw', groups: ['*'], ...over })

  it('mantém o item com url https', () => {
    assert.equal(row({ url: 'https://draw.brenon.cloud' }).url, 'https://draw.brenon.cloud')
    assert.equal(row({ launchUrl: 'https://draw.brenon.cloud' }).url, 'https://draw.brenon.cloud')
  })
  for (const [name, value] of Object.entries(REFUSED)) {
    it(`some com url ${name}`, () => assert.equal(row({ url: value }), null))
    it(`some com launchUrl ${name}`, () => assert.equal(row({ launchUrl: value }), null))
  }
  it('docsUrl e statusUrl https passam; o resto vira vazio e o item fica', () => {
    const ok = row({ url: 'https://draw.brenon.cloud', docsUrl: 'https://d.brenon.cloud', statusUrl: 'https://s.brenon.cloud' })
    assert.deepEqual([ok.docsUrl, ok.statusUrl], ['https://d.brenon.cloud', 'https://s.brenon.cloud'])
    for (const value of Object.values(REFUSED)) {
      const bad = row({ url: 'https://draw.brenon.cloud', docsUrl: value, statusUrl: value })
      assert.deepEqual([bad.url, bad.docsUrl, bad.statusUrl], ['https://draw.brenon.cloud', '', ''])
    }
  })
  it('a página do serviço usa os links do catálogo e, recusados, os fatos fixos', () => {
    const live = serviceDetails(row({ url: 'https://draw.brenon.cloud', docsUrl: 'https://d.brenon.cloud' }))
    assert.equal(live.docsUrl, 'https://d.brenon.cloud')
    const refused = serviceDetails(row({ url: 'https://draw.brenon.cloud', docsUrl: 'javascript:alert(1)' }))
    assert.equal(refused.docsUrl, 'https://brenon.cloud/service?service=draw')
    assert.equal(refused.statusUrl, 'https://status.brenon.cloud')
  })
})

describe('painel: tuiUrl e launchUrl', () => {
  it('aceitam https explícito e o derivado do hostname', () => {
    assert.equal(hermesTuiUrl({ tuiUrl: 'https://agent-x.brenon.cloud/hermes/tui' }), 'https://agent-x.brenon.cloud/hermes/tui')
    assert.equal(hermesTuiUrl({ hostname: 'agent-x.brenon.cloud' }), 'https://agent-x.brenon.cloud/hermes/tui')
    assert.equal(hermesDashboardUrl({ launchUrl: 'https://agent-x.brenon.cloud/hermes' }), 'https://agent-x.brenon.cloud/hermes')
    assert.equal(hermesDashboardUrl({ hostname: 'agent-x.brenon.cloud' }), 'https://agent-x.brenon.cloud/hermes')
  })
  for (const [name, value] of Object.entries(REFUSED)) {
    if (typeof value !== 'string' || !value.trim()) continue
    it(`recusam ${name} explícito, sem cair no hostname`, () => {
      const instance = { hostname: 'agent-x.brenon.cloud', tuiUrl: value, launchUrl: value }
      assert.equal(hermesTuiUrl(instance), '')
      assert.equal(hermesDashboardUrl(instance), '')
      assert.equal(hermesDashboardChatUrl(instance, 's1'), '')
    })
  }
  it('recusam hostname que não forma uma URL', () => {
    assert.equal(hermesTuiUrl({ hostname: 'a b' }), '')
    assert.equal(hermesDashboardUrl({ hostname: 'a b' }), '')
  })
})

describe('iframe do painel', () => {
  const dock = readFileSync(new URL('../src/components/HermesDock.vue', import.meta.url), 'utf8')
  it('tem o sandbox decidido, sem forms nem navegação do topo', () => {
    const [, sandbox] = dock.match(/<iframe[^>]*\ssandbox="([^"]*)"/s)
    assert.deepEqual(sandbox.split(' '), ['allow-scripts', 'allow-same-origin', 'allow-popups', 'allow-popups-to-escape-sandbox'])
  })
})

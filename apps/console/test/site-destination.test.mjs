import test from 'node:test'
import assert from 'node:assert/strict'
import { siteDestination, siteUrl } from '../src/config/site-destination.mjs'
import { forgetLocalData } from '../src/config/local-data.mjs'

const ACCEPTED = [
  ['agent-x.brenon.cloud', 'https://agent-x.brenon.cloud/'],
  ['AGENT-X.brenon.cloud', 'https://agent-x.brenon.cloud/'],
  ['a.b.brenon.cloud', 'https://a.b.brenon.cloud/']
]

const REFUSED = [
  '', ' ', 'brenon.cloud', '.brenon.cloud', 'outro.example', 'x.brenon.cloud.outro.example', 'https://x.brenon.cloud',
  'x.brenon.cloud:8443', 'x.brenon.cloud:443', 'u@x.brenon.cloud', 'u:p@x.brenon.cloud', 'x.brenon.cloud/p',
  'x.brenon.cloud\\y', 'x.brenon.cloud?q=1', 'x.brenon.cloud#f', 'javascript:alert(1)//x.brenon.cloud',
  ' x.brenon.cloud', 'x .brenon.cloud', '-x.brenon.cloud', 'x..brenon.cloud', 'xbrenon.cloud', 'outro.example/.brenon.cloud',
  'x%2ebrenon.cloud', 'xn--é.brenon.cloud', 'é.brenon.cloud', null, undefined, 42, {}, ['x.brenon.cloud']
]

for (const [host, url] of ACCEPTED) {
  test(`destino aceita ${host}`, () => assert.equal(siteUrl(host), url))
}

for (const host of REFUSED) {
  test(`destino recusa ${JSON.stringify(host)}`, () => assert.equal(siteUrl(host), null))
}

test('destino vem do hostname da resposta', () => {
  assert.equal(siteDestination({ ok: true, hostname: 'agent-x.brenon.cloud' }), 'https://agent-x.brenon.cloud/')
})

test('resposta sem hostname não tem destino', () => {
  for (const response of [{ ok: true }, { ok: true, hostname: '' }, null, undefined, 'agent-x.brenon.cloud']) {
    assert.equal(siteDestination(response), null)
  }
})

function memoryStorage(entries) {
  const map = new Map(Object.entries(entries))
  return { map, removeItem: (key) => map.delete(key) }
}

test('sair apaga plano e preferências do e-mail e mantém o resto', () => {
  const storage = memoryStorage({
    'brenon-console-plan:a@x.com': '{"plan":"pro","customerId":"cus_1"}',
    'brenon-console:a@x.com': '{"favorites":["draw"]}',
    'brenon-console-plan:b@x.com': '{"plan":"pro"}',
    'brenon-console-lang': 'pt'
  })
  forgetLocalData(storage, 'A@x.com')
  assert.deepEqual([...storage.map.keys()], ['brenon-console-plan:b@x.com', 'brenon-console-lang'])
})

test('sem e-mail ou sem storage, nada é apagado', () => {
  const storage = memoryStorage({ 'brenon-console:anon': '{}' })
  forgetLocalData(storage, '')
  forgetLocalData(null, 'a@x.com')
  assert.equal(storage.map.size, 1)
})

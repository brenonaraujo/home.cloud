import test from 'node:test'
import assert from 'node:assert/strict'
import { safeReturnTo } from '../src/config/return-to.mjs'

const ORIGIN = 'https://console.test'

const REFUSED = [
  'https://x', `${ORIGIN}/services`, '//x', '/\\x', '/\t/x', '/\n/x', '/.//x', '/x/..//y', '/%2Fx',
  '/auth', '/auth/callback', '/auth/continue?x=1', '/AUTH/callback', '/%61uth/callback', '/auth%2Fcallback',
  '/x/../auth/callback', '/%2e/auth/callback', '/%E0%A4%A', '/%', 'services', 'javascript:alert(1)',
  '', null, undefined, {}, ['/services']
]

const ACCEPTED = [
  '/', '/services?x=1#y', '/host-auth?host=a.brenon.cloud', '/services/draw', '/authors', '/x?next=/auth/callback',
  '/services?q=a%20b#c%2Fd'
]

for (const value of REFUSED) {
  test(`returnTo recusa ${JSON.stringify(value)}`, () => assert.equal(safeReturnTo(value, ORIGIN), '/'))
}

for (const value of ACCEPTED) {
  test(`returnTo mantém ${value}`, () => assert.equal(safeReturnTo(value, ORIGIN), value))
}

test('returnTo devolve o caminho normalizado', () => {
  assert.equal(safeReturnTo('/x/../services?x=1#y', ORIGIN), '/services?x=1#y')
})

test('sem origem conhecida, só resta a visão geral', () => {
  assert.equal(safeReturnTo('/services', undefined), '/')
})

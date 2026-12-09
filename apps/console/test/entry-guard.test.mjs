import test from 'node:test'
import assert from 'node:assert/strict'
import { createEntryGuard } from '../src/config/entry-guard.mjs'
import { oidcSettings } from '../src/config/auth.js'

function fakeAuth(over = {}) {
  const auth = {
    ready: true,
    isAuthenticated: false,
    loginFailed: false,
    logins: [],
    hydrated: 0,
    async hydrate() {
      auth.hydrated += 1
      auth.ready = true
    },
    login(to) {
      auth.logins.push(to)
      return new Promise(() => {})
    },
    ...over
  }
  return auth
}

const run = (auth, path, mode = 'live', held = false) =>
  createEntryGuard(() => auth, () => mode, () => held)({ path: path.split('?')[0], fullPath: path })

test('depois de uma saída sem login novo barra a rota sem começar um login', async () => {
  const auth = fakeAuth()
  assert.equal(await run(auth, '/services', 'live', true), false)
  assert.deepEqual(auth.logins, [])
})

test('com sessão e a marca da saída a rota passa', async () => {
  const auth = fakeAuth({ isAuthenticated: true })
  assert.equal(await run(auth, '/services', 'live', true), true)
})

test('sem sessão barra a rota e começa um login com o destino completo', async () => {
  const auth = fakeAuth()
  assert.equal(await run(auth, '/services?x=1#y'), false)
  assert.deepEqual(auth.logins, ['/services?x=1#y'])
})

test('lê a sessão antes de decidir', async () => {
  const auth = fakeAuth({ ready: false })
  await run(auth, '/')
  assert.equal(auth.hydrated, 1)
})

test('depois de uma falha barra a rota sem começar outro login', async () => {
  const auth = fakeAuth({ loginFailed: true })
  assert.equal(await run(auth, '/'), false)
  assert.deepEqual(auth.logins, [])
})

test('login que falha não derruba o guard', async () => {
  const auth = fakeAuth({ login: () => Promise.reject(new Error('login_new')) })
  assert.equal(await run(auth, '/'), false)
})

test('com sessão a rota passa, mesmo depois de uma falha', async () => {
  const auth = fakeAuth({ isAuthenticated: true, loginFailed: true })
  assert.equal(await run(auth, '/billing'), true)
  assert.deepEqual(auth.logins, [])
})

test('as rotas de login e o modo preview passam sem login', async () => {
  const auth = fakeAuth()
  assert.equal(await run(auth, '/auth/callback'), true)
  assert.equal(await run(auth, '/auth/continue'), true)
  assert.equal(await run(auth, '/services', 'preview'), true)
  assert.deepEqual(auth.logins, [])
})

test('sem configuração nenhuma rota abre e nenhum login começa', async () => {
  const auth = fakeAuth({ ready: false })
  for (const path of ['/', '/account', '/auth/callback', '/auth/continue']) {
    assert.equal(await run(auth, path, 'unconfigured'), false)
  }
  assert.deepEqual(auth.logins, [])
  assert.equal(auth.hydrated, 1)
})

test('sem configuração nem uma sessão guardada abre a rota', async () => {
  const auth = fakeAuth({ isAuthenticated: true })
  assert.equal(await run(auth, '/billing', 'unconfigured'), false)
})

test('chamadas ao provedor têm limite de 10 s', () => {
  assert.equal(oidcSettings().requestTimeoutInSeconds, 10)
})

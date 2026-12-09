import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { LOGIN, LOGIN_DEFAULTS, loginModeVar, resolveLoginEnv } from '../src/config/login-env.mjs'
import { authMode, enrollmentFlow, ENROLLMENT_FLOW } from '../src/config/auth.js'
import { CONTROL_HOST, CONTROL_URL } from '../src/config/console-acl.mjs'
import { CONSOLE_CATALOG_URL } from '../src/api/consoleCatalogApi.js'

const OTHER = {
  VITE_OIDC_ISSUER: 'https://id.example.test/application/o/casa/',
  VITE_OIDC_CLIENT_ID: 'casa-console',
  VITE_OIDC_LIVE_HOST: 'console.example.test',
  VITE_CONTROL_URL: 'https://api.example.test'
}
const without = (key) => Object.fromEntries(Object.entries(OTHER).filter(([k]) => k !== key))
const unconfigured = { ok: false, issuer: '', clientId: '', liveHost: '', controlUrl: '' }

describe('configuração de login do build', () => {
  it('sem nenhuma variável usa os valores de console.brenon.cloud', () => {
    assert.deepEqual(LOGIN_DEFAULTS, {
      issuer: 'https://auth.brenon.cloud/application/o/console/',
      clientId: 'console',
      liveHost: 'console.brenon.cloud',
      controlUrl: 'https://control.brenon.cloud'
    })
    assert.deepEqual(resolveLoginEnv({}), { ok: true, ...LOGIN_DEFAULTS })
    assert.deepEqual(LOGIN, { ok: true, ...LOGIN_DEFAULTS })
    assert.equal(CONTROL_URL, 'https://control.brenon.cloud')
    assert.equal(CONTROL_HOST, 'control.brenon.cloud')
    assert.equal(CONSOLE_CATALOG_URL, 'https://control.brenon.cloud/api/v1/catalog')
  })

  it('variável vazia conta como ausente', () => {
    const empty = Object.fromEntries(Object.keys(OTHER).map((k) => [k, '']))
    assert.deepEqual(resolveLoginEnv(empty), { ok: true, ...LOGIN_DEFAULTS })
    assert.deepEqual(resolveLoginEnv({ ...OTHER, VITE_CONTROL_URL: '' }), unconfigured)
  })

  it('conjunto completo de outra instalação vale inteiro', () => {
    assert.deepEqual(resolveLoginEnv(OTHER), {
      ok: true,
      issuer: OTHER.VITE_OIDC_ISSUER,
      clientId: 'casa-console',
      liveHost: 'console.example.test',
      controlUrl: 'https://api.example.test'
    })
  })

  it('conjunto incompleto não herda o padrão de produção', () => {
    for (const key of Object.keys(OTHER)) assert.deepEqual(resolveLoginEnv(without(key)), unconfigured, key)
    assert.deepEqual(resolveLoginEnv({ VITE_OIDC_ISSUER: OTHER.VITE_OIDC_ISSUER }), unconfigured)
    assert.deepEqual(resolveLoginEnv({ VITE_CONTROL_URL: LOGIN_DEFAULTS.controlUrl }), unconfigured)
  })

  const MALFORMED = {
    VITE_OIDC_ISSUER: [
      'http://id.example.test/application/o/casa/', 'https://user:pw@id.example.test/o/', 'https://id.example.test/o/?x=1',
      'https://id.example.test/o/#x', 'https://id.example.test/o/?', 'javascript:alert(1)', '/application/o/casa/',
      ' https://id.example.test/o/', 'https://id.example.test\\o/', 'id.example.test'
    ],
    VITE_OIDC_CLIENT_ID: ['casa console', 'casa/console', 'casa?x', 'x'.repeat(129), ' '],
    VITE_OIDC_LIVE_HOST: [
      'https://console.example.test', 'console.example.test:443', 'Console.example.test', 'console.example.test/',
      '-console.example.test', 'console..example.test', 'console.example.test.', 'user@console.example.test', ' '
    ],
    VITE_CONTROL_URL: [
      'http://api.example.test', 'https://api.example.test/', 'https://api.example.test/api', 'https://u@api.example.test',
      'https://api.example.test?x', 'https://api.example.test#x', 'api.example.test', ' '
    ]
  }

  for (const [key, values] of Object.entries(MALFORMED)) {
    it(`${key} malformado dá unconfigured`, () => {
      for (const value of values) {
        assert.deepEqual(resolveLoginEnv({ ...OTHER, [key]: value }), unconfigured, value)
        assert.equal(authMode({ ...OTHER, [key]: value, VITE_OIDC_LIVE: '1' }, 'console.example.test'), 'unconfigured', value)
      }
    })
  }

  it('valor que não é texto é malformado', () => {
    assert.deepEqual(resolveLoginEnv({ ...OTHER, VITE_OIDC_CLIENT_ID: true }), unconfigured)
  })

  it('control com porta é aceito só como origem', () => {
    assert.equal(resolveLoginEnv({ ...OTHER, VITE_CONTROL_URL: 'https://api.example.test:8443' }).ok, true)
  })
})

describe('modo de login com a configuração', () => {
  it('VITE_OIDC_LIVE: 1, 0, ausente ou vazio; outro valor é malformado', () => {
    assert.equal(loginModeVar({}), 'host')
    assert.equal(loginModeVar({ VITE_OIDC_LIVE: '' }), 'host')
    assert.equal(loginModeVar({ VITE_OIDC_LIVE: '1' }), 'live')
    assert.equal(loginModeVar({ VITE_OIDC_LIVE: '0' }), 'preview')
    assert.equal(loginModeVar({ VITE_OIDC_LIVE: 'yes' }), 'invalid')
    assert.equal(loginModeVar({ VITE_OIDC_LIVE: 'constructor' }), 'invalid')
  })

  it('vazio deixa o host decidir', () => {
    assert.equal(authMode({ VITE_OIDC_LIVE: '' }, 'console.brenon.cloud'), 'live')
    assert.equal(authMode({ VITE_OIDC_LIVE: '' }, 'localhost'), 'unconfigured')
  })

  it('modo malformado não faz login nem no host live', () => {
    assert.equal(authMode({ VITE_OIDC_LIVE: 'yes' }, 'console.brenon.cloud'), 'unconfigured')
  })

  it('o host live de outra instalação decide sem a variável de modo', () => {
    assert.equal(authMode(OTHER, 'console.example.test'), 'live')
    assert.equal(authMode(OTHER, 'console.brenon.cloud'), 'unconfigured')
  })

  it('configuração inválida vence VITE_OIDC_LIVE, inclusive o preview', () => {
    assert.equal(authMode({ ...without('VITE_CONTROL_URL'), VITE_OIDC_LIVE: '1' }, 'console.example.test'), 'unconfigured')
    assert.equal(authMode({ ...without('VITE_CONTROL_URL'), VITE_OIDC_LIVE: '0' }, 'localhost'), 'unconfigured')
  })
})

describe('cadastro', () => {
  it('só existe com o issuer do lab', () => {
    assert.equal(ENROLLMENT_FLOW, 'https://auth.brenon.cloud/if/flow/bankdefi-enrollment-flow/')
    assert.equal(enrollmentFlow(LOGIN_DEFAULTS.issuer), ENROLLMENT_FLOW)
    assert.equal(enrollmentFlow(OTHER.VITE_OIDC_ISSUER), '')
    assert.equal(enrollmentFlow(''), '')
  })
})

import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  beginSignOut,
  endSignOut,
  holdSignOut,
  SIGN_OUT_KEY,
  signOutHeld,
  signOutInterrupted,
  signOutSent
} from '../src/config/sign-out-mark.mjs'

class MemoryStorage {
  #items = new Map()
  getItem(key) { return this.#items.has(key) ? this.#items.get(key) : null }
  setItem(key, value) { this.#items.set(key, String(value)) }
  removeItem(key) { this.#items.delete(key) }
}

let loadType = 'navigate'
const PENDING = `${SIGN_OUT_KEY}-pending`

beforeEach(() => {
  loadType = 'navigate'
  globalThis.window = { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage() }
  globalThis.performance.getEntriesByType = () => [{ type: loadType }]
})

/** Outra aba: mesmo localStorage, sessionStorage novo. */
function otherTab() {
  window.sessionStorage = new MemoryStorage()
}

test('sem saída nada fica barrado', () => {
  assert.equal(signOutHeld(), false)
  assert.equal(signOutInterrupted(), false)
})

test('marca iniciada: qualquer carga, em qualquer aba, retoma a saída', () => {
  beginSignOut()
  assert.equal(signOutHeld(), true)
  assert.equal(signOutInterrupted(), true)
  otherTab()
  assert.equal(signOutInterrupted(), true)
})

test('marca enviada: outra carga não retoma a saída e a entrada continua barrada', () => {
  beginSignOut()
  signOutSent()
  assert.equal(window.localStorage.getItem(PENDING), 'sent')
  assert.equal(signOutInterrupted(), false)
  assert.equal(signOutInterrupted(), false)
  otherTab()
  assert.equal(signOutInterrupted(), false)
  assert.equal(signOutHeld(), true)
})

test('marca enviada: só recarregar a aba que foi ao provedor retoma a saída, uma vez', () => {
  beginSignOut()
  signOutSent()
  loadType = 'reload'
  assert.equal(signOutInterrupted(), true)
  assert.equal(signOutInterrupted(), false)
  assert.equal(signOutHeld(), true)
})

test('saída que termina sem o provedor deixa a marca enviada, sem retomar ao recarregar', () => {
  beginSignOut()
  holdSignOut()
  loadType = 'reload'
  assert.equal(window.localStorage.getItem(PENDING), 'sent')
  assert.equal(signOutInterrupted(), false)
  assert.equal(signOutHeld(), true)
})

test('sem saída, holdSignOut não cria marca', () => {
  holdSignOut()
  assert.equal(signOutHeld(), false)
})

test('só o fim do login apaga a marca, e o identificador da saída fica', () => {
  beginSignOut()
  const mark = window.localStorage.getItem(SIGN_OUT_KEY)
  signOutSent()
  endSignOut()
  assert.equal(signOutHeld(), false)
  assert.equal(window.localStorage.getItem(SIGN_OUT_KEY), mark)
  loadType = 'reload'
  assert.equal(signOutInterrupted(), false)
})

test('sem armazenamento a saída segue sem marca', () => {
  globalThis.window = {}
  beginSignOut()
  signOutSent()
  assert.equal(signOutHeld(), false)
  assert.equal(signOutInterrupted(), false)
})

import { WebStorageStateStore } from 'oidc-client-ts'

/**
 * Cada saída grava no localStorage um identificador novo, sem dado da conta, que fica até
 * a próxima saída. Cada sessão guarda o identificador que valia quando foi criada: se ele
 * mudou, a sessão é de antes da saída e não vale mais, nesta aba ou em outra. Não usa relógio.
 */
export const SIGN_OUT_KEY = 'brenon-console-signout'
// No localStorage, a saída começou; no sessionStorage, a página já foi mandada ao provedor.
const PENDING_KEY = `${SIGN_OUT_KEY}-pending`

// Sem armazenamento, a saída segue sem a marca.
function tryStorage(name, use) {
  try {
    return use(window[name])
  } catch {
    return null
  }
}

const read = (name, key) => tryStorage(name, (store) => store.getItem(key)) || ''
const write = (name, key, value) => tryStorage(name, (store) => store.setItem(key, value))
const remove = (name, key) => tryStorage(name, (store) => store.removeItem(key))
const currentMark = () => read('localStorage', SIGN_OUT_KEY)

export function beginSignOut() {
  write('localStorage', PENDING_KEY, '1')
  write('localStorage', SIGN_OUT_KEY, crypto.randomUUID())
}

export function signOutSent() {
  write('sessionStorage', PENDING_KEY, currentMark())
  remove('localStorage', PENDING_KEY)
}

export function endSignOut() {
  remove('sessionStorage', PENDING_KEY)
  remove('localStorage', PENDING_KEY)
}

/**
 * A carga atual interrompeu uma saída? Antes da ida ao provedor, qualquer carga interrompe.
 * Depois dela, só recarregar: quem chega por link ou por Voltar já passou pelo provedor.
 */
export function signOutInterrupted() {
  if (read('localStorage', PENDING_KEY)) return true
  const sent = read('sessionStorage', PENDING_KEY)
  remove('sessionStorage', PENDING_KEY)
  const [load] = performance.getEntriesByType('navigation')
  return Boolean(sent) && sent === currentMark() && load?.type === 'reload'
}

/** sessionStorage do oidc-client-ts que recusa e apaga a sessão anterior à última saída. */
export class SessionStore extends WebStorageStateStore {
  constructor() {
    super({ store: window.sessionStorage })
  }

  async set(key, value) {
    await super.set(key, JSON.stringify({ ...JSON.parse(value), signOutMark: currentMark() }))
  }

  async get(key) {
    const value = await super.get(key)
    if (!value || (JSON.parse(value).signOutMark || '') === currentMark()) return value
    await this.remove(key)
    return null
  }
}

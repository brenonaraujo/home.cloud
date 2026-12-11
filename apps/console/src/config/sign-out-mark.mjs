import { WebStorageStateStore } from 'oidc-client-ts'

/**
 * Cada saída grava no localStorage um identificador novo, sem dado da conta, que fica até
 * a próxima saída. Cada sessão guarda o identificador que valia quando foi criada: se ele
 * mudou, a sessão é de antes da saída e não vale mais, nesta aba ou em outra. Não usa relógio.
 */
export const SIGN_OUT_KEY = 'brenon-console-signout'
/**
 * No localStorage, a marca da saída tem dois estados, que valem para todas as abas:
 * iniciada (antes da ida ao provedor) e enviada (depois dela). Só um login concluído a apaga.
 * No sessionStorage, a aba guarda a marca que mandou ao provedor.
 */
const PENDING_KEY = `${SIGN_OUT_KEY}-pending`
const SENT = 'sent'
/**
 * Aba guarda, por login, a marca que valia quando ele começou (antes da ida ao provedor).
 * Sem ela, a sessão gravaria a marca de quando o login terminou: uma saída em outra aba
 * durante a ida e volta do provedor passaria despercebida, porque a marca já teria mudado
 * para a mesma que a sessão nova grava ao chegar.
 */
const LOGIN_START_KEY = `${SIGN_OUT_KEY}-login-start`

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
const pending = () => read('localStorage', PENDING_KEY)

export function beginSignOut() {
  write('localStorage', PENDING_KEY, 'started')
  write('localStorage', SIGN_OUT_KEY, crypto.randomUUID())
}

/** Antes da ida ao provedor: guarda a marca desta aba, para a sessão gravar a de quando começou. */
export function beginLogin() {
  write('sessionStorage', LOGIN_START_KEY, currentMark())
}

/** A marca de quando o login em curso começou; sem uma em curso nesta aba, a atual. */
function loginStartMark() {
  const raw = tryStorage('sessionStorage', (store) => store.getItem(LOGIN_START_KEY))
  return raw === null || raw === undefined ? currentMark() : raw
}

export function signOutSent() {
  write('sessionStorage', PENDING_KEY, currentMark())
  write('localStorage', PENDING_KEY, SENT)
}

/** A saída terminou sem login novo: a marca fica enviada e esta aba não a retoma ao recarregar. */
export function holdSignOut() {
  remove('sessionStorage', PENDING_KEY)
  if (pending()) write('localStorage', PENDING_KEY, SENT)
}

/** Só depois de um login concluído. */
export function endSignOut() {
  remove('sessionStorage', PENDING_KEY)
  remove('localStorage', PENDING_KEY)
  remove('sessionStorage', LOGIN_START_KEY)
}

/** Houve uma saída sem login novo depois: nada entra sozinho e o login pede a senha de novo. */
export const signOutHeld = () => Boolean(pending())

/**
 * A carga atual interrompeu uma saída? Com a marca iniciada, qualquer carga interrompe.
 * Com ela enviada, só recarregar a aba que foi ao provedor: quem chega por link, por Voltar
 * ou em outra aba já passou pelo provedor.
 */
export function signOutInterrupted() {
  if (pending() && pending() !== SENT) return true
  const sent = read('sessionStorage', PENDING_KEY)
  remove('sessionStorage', PENDING_KEY)
  const [load] = performance.getEntriesByType('navigation')
  return Boolean(sent) && sent === currentMark() && load?.type === 'reload'
}

/**
 * sessionStorage do oidc-client-ts que recusa e apaga a sessão anterior à última saída.
 * Grava a marca de quando o login começou, não a de quando terminou: uma saída em outra
 * aba durante a ida e volta ao provedor já teria trocado a marca atual pela nova,
 * e a sessão que está chegando a gravaria como válida se lesse a marca ao terminar.
 */
export class SessionStore extends WebStorageStateStore {
  constructor() {
    super({ store: window.sessionStorage })
  }

  async set(key, value) {
    await super.set(key, JSON.stringify({ ...JSON.parse(value), signOutMark: loginStartMark() }))
  }

  async get(key) {
    const value = await super.get(key)
    if (!value || (JSON.parse(value).signOutMark || '') === currentMark()) return value
    await this.remove(key)
    return null
  }
}

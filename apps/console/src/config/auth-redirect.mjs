import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts'
import { oidcSettings } from './auth.js'
import { beginLogin, endSignOut, holdSignOut, signOutHeld, signOutSent } from './sign-out-mark.mjs'

function within(ms, promise) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

/**
 * Leva a página ao provedor. No caminho feliz a página sai e a promise não
 * termina. Rejeita se o provedor não responder em `ms` ou se `signal` abortar;
 * resolve se a pessoa voltar e o navegador restaurar esta página do cache.
 * Se outra navegação começar antes, ela ganha: aqui nada navega nem a interrompe.
 * Com sessão (`hasSession`), o limite só avisa: parar a página cancelaria as chamadas
 * à API em andamento, e a ida que a pessoa pediu ainda pode abrir atrasada.
 * Depois de uma saída sem login novo, pede ao provedor a senha de novo.
 */
export async function redirectToProvider(manager, returnTo, ms, { signal, hasSession }) {
  const listeners = new AbortController()
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: listeners.signal })
  let redirecting = false
  let overtaken = false
  const cancelled = new Promise((_, reject) => on(signal, 'abort', () => reject(new Error('cancelled'))))
  // O primeiro beforeunload depois do redirect é o dele; qualquer outro é de outra navegação.
  on(window, 'beforeunload', () => {
    if (redirecting) redirecting = false
    else overtaken = true
  })
  try {
    // Separado do redirect, para que uma resposta atrasada nunca navegue sozinha.
    await Promise.race([within(ms, manager.metadataService.getMetadata()), cancelled])
    if (overtaken) throw new Error('overtaken')
    const restored = new Promise((resolve, reject) => {
      // signinRedirect também resolve no pageshow da carga inicial: só o erro interessa.
      on(window, 'pageshow', (event) => event.persisted && resolve())
      redirecting = true
      const prompt = signOutHeld() ? { prompt: 'login' } : {}
      // Antes de ir ao provedor: a sessão que voltar grava a marca de agora, não a de quando chegar.
      beginLogin()
      manager.signinRedirect({ state: { returnTo }, ...prompt }).catch(reject)
    })
    await Promise.race([within(ms, restored), cancelled]).catch((err) => {
      if (!hasSession && !overtaken && !signal.aborted) window.stop()
      throw err
    })
  } finally {
    listeners.abort()
  }
}

/**
 * Conclui o login em até `ms`. O oidc-client-ts grava a sessão por conta própria,
 * então a troca roda num gerente com armazenamento em memória: só o resultado que
 * chega a tempo vira sessão, e uma resposta atrasada não tem onde gravar.
 * Só aqui, com o login concluído, a marca da saída some.
 */
export async function completeAtProvider(manager, ms) {
  const userStore = new WebStorageStateStore({ store: new InMemoryWebStorage() })
  const draft = new UserManager({ ...oidcSettings(), userStore })
  const user = await within(ms, draft.signinRedirectCallback())
  await manager.storeUser(user)
  endSignOut()
  return user
}

/** Navega e só termina se a pessoa voltar e o navegador restaurar esta página do cache. */
export function leavePage(navigate) {
  return new Promise((resolve, reject) => {
    window.addEventListener('pageshow', function onShow(event) {
      if (!event.persisted) return
      window.removeEventListener('pageshow', onShow)
      resolve()
    })
    navigate(reject)
  })
}

/**
 * Apaga a sessão local e leva a página à saída do provedor. Sem resposta em `ms`,
 * na consulta ou na página de saída, leva a `home`. Em todo caso a marca fica enviada.
 */
export async function signOutAtProvider(manager, hint, home, ms) {
  const request = { id_token_hint: hint, post_logout_redirect_uri: home }
  let overtaken = false
  const onUnload = () => { overtaken = true }
  window.addEventListener('beforeunload', onUnload)
  try {
    await manager.removeUser()
    // Separado do redirect, para que uma resposta atrasada nunca navegue sozinha.
    await within(ms, manager.metadataService.getMetadata())
    window.removeEventListener('beforeunload', onUnload)
    overtaken = false
    signOutSent()
    await within(ms, leavePage((fail) => manager.signoutRedirect(request).catch(fail)))
  } catch {
    window.removeEventListener('beforeunload', onUnload)
    // Recarregar derruba a consulta: a marca fica para a carga nova retomar a saída.
    if (overtaken) await new Promise((resolve) => setTimeout(resolve, 1000))
    holdSignOut()
    await leavePage(() => window.location.replace(home))
  }
  holdSignOut()
}

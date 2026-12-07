import { AUTH_CALLBACK_PATH, AUTH_CONTINUE_PATH, isLiveOidc } from './auth.js'

/**
 * Sem sessão, nenhuma rota protegida resolve: App.vue mostra a tela de entrada.
 * Depois de uma falha, só um clique da pessoa começa outro login.
 */
export function createEntryGuard(getAuth, isLive = isLiveOidc) {
  return async (to) => {
    const auth = getAuth()
    if (!auth.ready) await auth.hydrate()
    if (!isLive()) return true
    if (to.path === AUTH_CALLBACK_PATH || to.path === AUTH_CONTINUE_PATH) return true
    if (auth.isAuthenticated) return true
    if (!auth.loginFailed) auth.login(to.fullPath).catch(() => {})
    return false
  }
}

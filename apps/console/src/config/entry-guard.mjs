import { AUTH_CALLBACK_PATH, AUTH_CONTINUE_PATH, authMode } from './auth.js'
import { signOutHeld } from './sign-out-mark.mjs'

/**
 * Sem sessão, nenhuma rota protegida resolve: App.vue mostra a tela de entrada.
 * Depois de uma falha ou de uma saída sem login novo, só um clique da pessoa começa outro login.
 * Sem configuração de login, nenhuma rota abre, nem as de retorno do provedor.
 */
export function createEntryGuard(getAuth, mode = authMode, held = signOutHeld) {
  return async (to) => {
    const auth = getAuth()
    if (!auth.ready) await auth.hydrate()
    if (mode() === 'preview') return true
    if (mode() === 'unconfigured') return false
    if (to.path === AUTH_CALLBACK_PATH || to.path === AUTH_CONTINUE_PATH) return true
    if (auth.isAuthenticated) return true
    if (!auth.loginFailed && !held()) auth.login(to.fullPath).catch(() => {})
    return false
  }
}

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { UserManager } from 'oidc-client-ts'
import {
  ENROLLMENT_FLOW,
  enrollmentContinueUri,
  identityFailureKind,
  isLiveOidc,
  offlineUser,
  oidcSettings,
  postLogoutRedirectUri,
  PROVIDER_TIMEOUT_MS
} from '../config/auth.js'
import { profileGroups, profileName } from '../config/auth-profile.mjs'
import { completeAtProvider, leavePage, redirectToProvider, signOutAtProvider } from '../config/auth-redirect.mjs'
import { PATHS } from '../config/console-paths.mjs'
import { safeReturnTo } from '../config/return-to.mjs'
import { beginSignOut, SessionStore, signOutInterrupted } from '../config/sign-out-mark.mjs'
import { useEntitlementStore } from './entitlementStore'

let manager
let attempt = null
let destination = PATHS.overview

function getManager() {
  if (!manager) manager = new UserManager({ ...oidcSettings(), userStore: new SessionStore() })
  return manager
}

async function storedUser() {
  const current = await getManager().getUser()
  return current && !current.expired ? current : null
}

function clearEntitlement(email) {
  try {
    useEntitlementStore().clear(email)
  } catch {
    /* pinia may not be ready in tests */
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const ready = ref(false)
  const error = ref(null)
  const leaving = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value?.access_token || user.value?.id_token))
  const loginFailed = computed(() => error.value === 'login_new' || error.value === 'interrupted' || error.value === 'elsewhere')
  const displayName = computed(() => profileName(user.value?.profile))
  const email = computed(() => user.value?.profile?.email || '')
  const username = computed(() => user.value?.profile?.preferred_username || '')
  const idToken = computed(() => user.value?.id_token || '')
  const groups = computed(() => profileGroups(user.value?.profile))

  function enterOffline() {
    user.value = offlineUser()
    ready.value = true
  }

  function resumeSignOut() {
    if (!leaving.value && !signOutInterrupted()) return false
    ready.value = true
    logout()
    return true
  }

  async function hydrate() {
    error.value = null
    if (!isLiveOidc()) return enterOffline()
    if (resumeSignOut()) return
    try {
      user.value = await storedUser()
    } catch {
      error.value = identityFailureKind('session')
      user.value = null
    } finally {
      ready.value = true
    }
  }

  /** Página restaurada do cache ou saída em outra aba: a memória pode não ser mais a da sessão guardada. */
  async function restore() {
    if (leaving.value || !isLiveOidc()) return
    const current = await storedUser().catch(() => null)
    if (!current) {
      attempt?.abort()
      clearEntitlement()
      user.value = null
      // Sessão perdida sem este login ter tentado nada: outra aba encerrou de verdade, não falhou.
      error.value = identityFailureKind('elsewhere')
    } else if (current.profile.sub === user.value?.profile.sub) {
      user.value = current
    } else {
      ready.value = false
      window.location.reload()
    }
  }

  async function login(returnTo = PATHS.overview) {
    if (!isLiveOidc()) return enterOffline()
    if (attempt || leaving.value) return
    destination = safeReturnTo(returnTo)
    const { signal } = (attempt = new AbortController())
    error.value = null
    try {
      const options = { signal, hasSession: isAuthenticated.value }
      await redirectToProvider(getManager(), destination, PROVIDER_TIMEOUT_MS, options)
      error.value = identityFailureKind('interrupted')
    } catch {
      if (signal.aborted) return
      error.value = identityFailureKind('login_new')
      throw new Error('login_new')
    } finally {
      attempt = null
    }
  }

  const retryLogin = (returnTo) => login(returnTo || destination)

  /**
   * Re-run the OIDC round trip so a new plan/staff group lands on this
   * session. Authentik keeps its own SSO session, so this bounces straight
   * back without asking for a password.
   */
  async function refreshSession(returnTo = PATHS.overview) {
    if (!isLiveOidc()) return
    await login(returnTo)
  }

  function signup() {
    if (!isLiveOidc() || !ENROLLMENT_FLOW) return enterOffline()
    const next = encodeURIComponent(enrollmentContinueUri())
    window.location.href = `${ENROLLMENT_FLOW}?next=${next}`
  }

  async function completeLogin() {
    if (!isLiveOidc()) {
      enterOffline()
      return PATHS.overview
    }
    if (leaving.value) throw new Error('interrupted')
    try {
      user.value = await completeAtProvider(getManager(), PROVIDER_TIMEOUT_MS)
    } catch {
      if (!isAuthenticated.value) error.value = identityFailureKind('interrupted')
      throw new Error('interrupted')
    }
    return safeReturnTo(user.value?.state?.returnTo)
  }

  /** Só o logout navega durante a saída; ele termina se a pessoa voltar pela página em cache. */
  async function logout() {
    if (leaving.value) return
    leaving.value = true
    const home = postLogoutRedirectUri()
    const hint = user.value?.id_token
    attempt?.abort()
    // Uma ida ao pagamento ou ao provedor ainda abrindo tomaria o lugar da saída.
    if (isAuthenticated.value) window.stop()
    if (isLiveOidc()) beginSignOut()
    clearEntitlement(email.value)
    user.value = null
    error.value = null
    if (isLiveOidc()) await signOutAtProvider(getManager(), hint, home, PROVIDER_TIMEOUT_MS)
    else await leavePage(() => window.location.replace(home))
    leaving.value = false
    error.value = identityFailureKind('interrupted')
  }

  return {
    user,
    ready,
    error,
    leaving,
    isAuthenticated,
    loginFailed,
    displayName,
    email,
    username,
    groups,
    idToken,
    hydrate,
    restore,
    login,
    retryLogin,
    refreshSession,
    signup,
    completeLogin,
    logout
  }
})

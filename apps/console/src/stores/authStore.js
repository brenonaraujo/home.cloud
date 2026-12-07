import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { UserManager } from 'oidc-client-ts'
import {
  ENROLLMENT_FLOW,
  enrollmentContinueUri,
  identityFailureKind,
  isLiveOidc,
  oidcSettings,
  postLogoutRedirectUri,
  PREVIEW_USER,
  PROVIDER_TIMEOUT_MS
} from '../config/auth.js'
import { profileGroups, profileName } from '../config/auth-profile.mjs'
import { completeAtProvider, redirectToProvider, signOutAtProvider } from '../config/auth-redirect.mjs'
import { PATHS } from '../config/console-paths.mjs'
import { safeReturnTo } from '../config/return-to.mjs'
import { useEntitlementStore } from './entitlementStore'

let manager
let attempt = null
let destination = PATHS.overview

function getManager() {
  if (!manager) manager = new UserManager(oidcSettings())
  return manager
}

function clearEntitlement() {
  try {
    useEntitlementStore().clear()
  } catch {
    /* pinia may not be ready in tests */
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const ready = ref(false)
  const error = ref(null)

  const isAuthenticated = computed(() => Boolean(user.value?.access_token || user.value?.id_token))
  const loginFailed = computed(() => error.value === 'login_new' || error.value === 'interrupted')
  const displayName = computed(() => profileName(user.value?.profile))
  const email = computed(() => user.value?.profile?.email || '')
  const username = computed(() => user.value?.profile?.preferred_username || '')
  const idToken = computed(() => user.value?.id_token || '')
  const groups = computed(() => profileGroups(user.value?.profile))

  function enterPreview() {
    user.value = PREVIEW_USER
    ready.value = true
  }

  async function hydrate() {
    error.value = null
    if (!isLiveOidc()) return enterPreview()
    try {
      const current = await getManager().getUser()
      user.value = current && !current.expired ? current : null
    } catch {
      error.value = identityFailureKind('session')
      user.value = null
    } finally {
      ready.value = true
    }
  }

  async function login(returnTo = PATHS.overview) {
    if (!isLiveOidc()) return enterPreview()
    if (attempt) return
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
    if (!isLiveOidc()) return enterPreview()
    const next = encodeURIComponent(enrollmentContinueUri())
    window.location.href = `${ENROLLMENT_FLOW}?next=${next}`
  }

  async function completeLogin() {
    if (!isLiveOidc()) {
      enterPreview()
      return PATHS.overview
    }
    try {
      user.value = await completeAtProvider(getManager(), PROVIDER_TIMEOUT_MS)
    } catch {
      if (!isAuthenticated.value) error.value = identityFailureKind('interrupted')
      throw new Error('interrupted')
    }
    return safeReturnTo(user.value?.state?.returnTo)
  }

  async function logout() {
    const home = postLogoutRedirectUri()
    const hint = user.value?.id_token
    attempt?.abort()
    user.value = null
    error.value = null
    clearEntitlement()
    if (!isLiveOidc()) return window.location.replace(home)
    await signOutAtProvider(getManager(), hint, home)
  }

  return {
    user,
    ready,
    error,
    isAuthenticated,
    loginFailed,
    displayName,
    email,
    username,
    groups,
    idToken,
    hydrate,
    login,
    retryLogin,
    refreshSession,
    signup,
    completeLogin,
    logout
  }
})

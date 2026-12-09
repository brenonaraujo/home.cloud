import { entitlementKey } from './console-entitlement.mjs'
import { prefsKey } from './console-prefs.mjs'

/** Apaga do navegador o que leva o e-mail da pessoa: plano (com customerId) e preferências. */
export function forgetLocalData(storage, email) {
  const key = String(email || '').toLowerCase()
  if (!storage || !key) return
  for (const name of [entitlementKey(key), prefsKey(key)]) {
    try {
      storage.removeItem(name)
    } catch {
      /* storage indisponível */
    }
  }
}

function within(ms, promise) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

/**
 * Leva a página ao provedor. No caminho feliz a página sai e a promise não
 * termina. Rejeita se o provedor não responder em `ms`; resolve se a pessoa
 * voltar e o navegador restaurar esta página do cache.
 */
export async function redirectToProvider(manager, returnTo, ms) {
  // Separado do redirect, para que uma resposta atrasada nunca navegue sozinha.
  await within(ms, manager.metadataService.getMetadata())
  let onShow
  const restored = new Promise((resolve, reject) => {
    // signinRedirect também resolve no pageshow da carga inicial: só o erro interessa.
    onShow = (event) => event.persisted && resolve()
    window.addEventListener('pageshow', onShow)
    manager.signinRedirect({ state: { returnTo } }).catch(reject)
  })
  try {
    await within(ms, restored)
  } catch (err) {
    window.stop()
    throw err
  } finally {
    window.removeEventListener('pageshow', onShow)
  }
}

export async function signOutAtProvider(manager, hint, home) {
  try {
    await manager.signoutRedirect({ id_token_hint: hint, post_logout_redirect_uri: home })
  } catch {
    try {
      await manager.removeUser()
    } catch {
      /* still send them home */
    }
    window.location.replace(home)
  }
}

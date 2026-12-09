// Provedor e control de uma instalação, como o build os recebe.

/** O lab: os padrões do build sem variáveis de login. */
export const LAB = {
  issuer: 'https://auth.brenon.cloud/application/o/console/',
  clientId: 'console',
  control: 'https://control.brenon.cloud'
}

/** Outra instalação: nenhum endereço em brenon.cloud. */
export const OTHER = {
  issuer: 'https://id.example.test/application/o/casa/',
  clientId: 'casa-console',
  liveHost: 'console.example.test',
  control: 'https://api.example.test'
}

/** Variáveis de build que levam a instalação ao bundle. */
export const buildEnv = ({ issuer, clientId, liveHost, control }) => ({
  VITE_OIDC_ISSUER: issuer,
  VITE_OIDC_CLIENT_ID: clientId,
  VITE_OIDC_LIVE_HOST: liveHost,
  VITE_CONTROL_URL: control
})

/** Endereços do provedor (layout do Authentik) e do control. */
export function endpoints({ issuer, control }) {
  const base = `${new URL(issuer).origin}/application/o`
  return {
    issuer,
    authorize: `${base}/authorize/`,
    token: `${base}/token/`,
    userinfo: `${base}/userinfo/`,
    endSession: `${issuer}end-session/`,
    control: `${control}/api/v1`
  }
}

export function discoveryOf(instance = LAB) {
  const ep = endpoints(instance)
  return {
    issuer: ep.issuer,
    authorization_endpoint: ep.authorize,
    token_endpoint: ep.token,
    userinfo_endpoint: ep.userinfo,
    end_session_endpoint: ep.endSession,
    jwks_uri: `${ep.issuer}jwks/`
  }
}

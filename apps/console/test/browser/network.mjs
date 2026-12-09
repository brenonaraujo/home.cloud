const ISSUER = 'https://auth.brenon.cloud/application/o/console/'
const AUTHORIZE = 'https://auth.brenon.cloud/application/o/authorize/'
const TOKEN = 'https://auth.brenon.cloud/application/o/token/'
const USERINFO = 'https://auth.brenon.cloud/application/o/userinfo/'
const END_SESSION = 'https://auth.brenon.cloud/application/o/console/end-session/'
const CONTROL = 'https://control.brenon.cloud/api/v1'

const PROFILE = { sub: 'fake-user', name: 'Test Member', email: 'member@example.test', groups: ['plan-free'] }
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600

export const DISCOVERY = {
  issuer: ISSUER,
  authorization_endpoint: AUTHORIZE,
  token_endpoint: TOKEN,
  userinfo_endpoint: USERINFO,
  end_session_endpoint: END_SESSION,
  jwks_uri: `${ISSUER}jwks/`
}

export const json = (body, status = 200) => ({
  status,
  contentType: 'application/json',
  headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' },
  body: JSON.stringify(body)
})

/** Resposta que o navegador aceita num fetch com `credentials: 'include'`. */
export function withCredentials(reply, origin) {
  const headers = { ...reply.headers, 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' }
  return { ...reply, headers }
}

function fakeIdToken() {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = { ...PROFILE, iss: ISSUER, aud: 'console', exp: inOneHour(), iat: inOneHour() - 3600 }
  return `${part({ alg: 'none' })}.${part(claims)}.fake`
}

/** Sessão falsa no formato que o oidc-client-ts guarda no sessionStorage. */
export function fakeSession(over = {}) {
  return {
    key: `oidc.user:${ISSUER}:console`,
    value: JSON.stringify({
      access_token: 'fake-access',
      id_token: fakeIdToken(),
      token_type: 'Bearer',
      scope: 'openid',
      profile: PROFILE,
      expires_at: inOneHour(),
      ...over
    })
  }
}

// Cada resposta é um objeto do Playwright, 'abort' ou 'hang' (nunca responde).
const DEFAULTS = {
  discovery: () => json(DISCOVERY),
  authorize: () => ({ contentType: 'text/html', body: '<h1>provider</h1>' }),
  endSession: () => ({ contentType: 'text/html', body: '<h1>signed out</h1>' }),
  site: () => ({ contentType: 'text/html', body: '<h1>site</h1>' }),
  token: () => json({ access_token: 'fake-access', id_token: fakeIdToken(), token_type: 'Bearer', expires_in: 3600 }),
  userinfo: () => json(PROFILE),
  catalog: () => json({ services: [] }),
  billing: () => json({ plan: '', status: '', customerId: '' }),
  hermes: () => json({ instances: [] }),
  checkout: () => json({ url: 'https://pay.example.test/' }),
  payment: () => ({ contentType: 'text/html', body: '<h1>payment</h1>' }),
  agentSite: () => ({ contentType: 'text/html', body: '<h1>agent</h1>' }),
  otherSite: () => ({ contentType: 'text/html', body: '<h1>other</h1>' }),
  analytics: () => ({ contentType: 'text/javascript', body: 'window.umami = { track: (fn) => console.log("visit " + fn({}).url) }' })
}

const URLS = {
  [`${ISSUER}.well-known/openid-configuration`]: 'discovery',
  [AUTHORIZE]: 'authorize',
  [TOKEN]: 'token',
  [END_SESSION]: 'endSession',
  'https://brenon.cloud/': 'site',
  [USERINFO]: 'userinfo',
  [`${CONTROL}/catalog`]: 'catalog',
  [`${CONTROL}/billing/me`]: 'billing',
  [`${CONTROL}/hermes/instances`]: 'hermes',
  [`${CONTROL}/billing/checkout`]: 'checkout',
  [`${CONTROL}/hermes/site/session`]: 'siteSession',
  'https://agent-x.brenon.cloud/': 'agentSite',
  'https://outro.example/': 'otherSite',
  'https://pay.example.test/': 'payment',
  'https://analytics.test/script.js': 'analytics'
}

export const ENTRY = ['discovery', 'authorize']
export const CALLBACK = ['discovery', 'token', 'userinfo']
export const SIGN_OUT = ['endSession', 'site']
export const SIGNED_IN = ['catalog', 'billing', 'hermes', 'analytics']

/**
 * `allow` lista as chamadas externas previstas; qualquer outra entra em `unexpected`.
 * `local` é um servidor do próprio teste em 127.0.0.1, que passa direto.
 */
export async function mockNetwork(context, origin, { allow = [], local = '', ...overrides }) {
  const net = { allow, defaults: DEFAULTS, replies: { ...DEFAULTS, ...overrides }, calls: [], unexpected: [], authorizeUrls: [] }
  net.count = (name) => net.calls.filter((call) => call === name).length
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin || (local && url.href === local)) return route.continue()
    const name = URLS[`${url.origin}${url.pathname}`]
    if (!net.allow.includes(name)) {
      net.unexpected.push(`${request.method()} ${url.origin}${url.pathname}`)
      return route.abort()
    }
    if (request.method() === 'OPTIONS') return route.fulfill(withCredentials(json({}), origin))
    net.calls.push(name)
    if (name === 'authorize') net.authorizeUrls.push(url)
    const reply = await net.replies[name]()
    if (reply === 'hang') return undefined
    return reply === 'abort' ? route.abort() : route.fulfill(reply)
  })
  return net
}

/** Destino que o login mais recente guardou no navegador. */
export async function returnToOf(page, net) {
  const key = `oidc.${net.authorizeUrls.at(-1).searchParams.get('state')}`
  const { origins } = await page.context().storageState()
  const stored = origins.flatMap((o) => o.localStorage).find((item) => item.name === key)
  return JSON.parse(stored.value).data.returnTo
}

export async function goToProvider(page, url) {
  await page.goto(url, { waitUntil: 'commit' })
  await page.waitForURL('https://auth.brenon.cloud/**')
}

/** Volta do provedor para o login mais recente. */
export function callbackUrl(net, params = { code: 'fake-code' }) {
  const sent = net.authorizeUrls.at(-1).searchParams
  return `${sent.get('redirect_uri')}?${new URLSearchParams({ ...params, state: sent.get('state') })}`
}

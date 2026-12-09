import { discoveryOf, endpoints, LAB } from './instance.mjs'

const PROFILE = { sub: 'fake-user', name: 'Test Member', email: 'member@example.test', groups: ['plan-free'] }
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600

export const DISCOVERY = discoveryOf()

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

function fakeIdToken({ issuer, clientId }) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = { ...PROFILE, iss: issuer, aud: clientId, exp: inOneHour(), iat: inOneHour() - 3600 }
  return `${part({ alg: 'none' })}.${part(claims)}.fake`
}

/** Sessão falsa no formato que o oidc-client-ts guarda no sessionStorage. */
export function fakeSession(over = {}, instance = LAB) {
  return {
    key: `oidc.user:${instance.issuer}:${instance.clientId}`,
    value: JSON.stringify({
      access_token: 'fake-access',
      id_token: fakeIdToken(instance),
      token_type: 'Bearer',
      scope: 'openid',
      profile: PROFILE,
      expires_at: inOneHour(),
      ...over
    })
  }
}

// Cada resposta é um objeto do Playwright, 'abort' ou 'hang' (nunca responde).
const defaultsFor = (instance) => ({
  discovery: () => json(discoveryOf(instance)),
  authorize: () => ({ contentType: 'text/html', body: '<h1>provider</h1>' }),
  endSession: () => ({ contentType: 'text/html', body: '<h1>signed out</h1>' }),
  site: () => ({ contentType: 'text/html', body: '<h1>site</h1>' }),
  token: () => json({ access_token: 'fake-access', id_token: fakeIdToken(instance), token_type: 'Bearer', expires_in: 3600 }),
  userinfo: () => json(PROFILE),
  catalog: () => json({ services: [] }),
  billing: () => json({ plan: '', status: '', customerId: '' }),
  hermes: () => json({ instances: [] }),
  checkout: () => json({ url: 'https://pay.example.test/' }),
  payment: () => ({ contentType: 'text/html', body: '<h1>payment</h1>' }),
  agentSite: () => ({ contentType: 'text/html', body: '<h1>agent</h1>' }),
  otherSite: () => ({ contentType: 'text/html', body: '<h1>other</h1>' }),
  analytics: () => ({ contentType: 'text/javascript', body: 'window.umami = { track: (fn) => console.log("visit " + fn({}).url) }' })
})

function urlsFor(instance) {
  const ep = endpoints(instance)
  return {
    [`${ep.issuer}.well-known/openid-configuration`]: 'discovery',
    [ep.authorize]: 'authorize',
    [ep.token]: 'token',
    [ep.endSession]: 'endSession',
    'https://brenon.cloud/': 'site',
    [ep.userinfo]: 'userinfo',
    [`${ep.control}/catalog`]: 'catalog',
    [`${ep.control}/billing/me`]: 'billing',
    [`${ep.control}/hermes/instances`]: 'hermes',
    [`${ep.control}/billing/checkout`]: 'checkout',
    [`${ep.control}/hermes/site/session`]: 'siteSession',
    'https://agent-x.brenon.cloud/': 'agentSite',
    'https://outro.example/': 'otherSite',
    'https://pay.example.test/': 'payment',
    'https://analytics.test/script.js': 'analytics'
  }
}

export const ENTRY = ['discovery', 'authorize']
export const CALLBACK = ['discovery', 'token', 'userinfo']
export const SIGN_OUT = ['endSession', 'site']
export const SIGNED_IN = ['catalog', 'billing', 'hermes', 'analytics']

/**
 * `allow` lista as chamadas externas previstas; qualquer outra entra em `unexpected`.
 * `local` é um servidor do próprio teste em 127.0.0.1, que passa direto.
 * `instance` dá o provedor e o control do build (padrão: o lab).
 */
export async function mockNetwork(context, origin, { allow = [], local = '', ...overrides }, instance = LAB) {
  const defaults = defaultsFor(instance)
  const urls = urlsFor(instance)
  const net = { allow, defaults, replies: { ...defaults, ...overrides }, calls: [], unexpected: [], authorizeUrls: [] }
  net.count = (name) => net.calls.filter((call) => call === name).length
  await context.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin || (local && url.href === local)) return route.continue()
    const name = urls[`${url.origin}${url.pathname}`]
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

export async function goToProvider(page, url, instance = LAB) {
  await page.goto(url, { waitUntil: 'commit' })
  await page.waitForURL(`${new URL(instance.issuer).origin}/**`)
}

/** Volta do provedor para o login mais recente. */
export function callbackUrl(net, params = { code: 'fake-code' }) {
  const sent = net.authorizeUrls.at(-1).searchParams
  return `${sent.get('redirect_uri')}?${new URLSearchParams({ ...params, state: sent.get('state') })}`
}

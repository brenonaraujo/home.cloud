// Pessoa logada com um agente pronto, e leitura de foco e cor na página renderizada.
import assert from 'node:assert/strict'
import { withPage } from './harness.mjs'
import { fakeSession, json, SIGNED_IN } from './network.mjs'

const AGENT = {
  id: 'agent-1',
  slug: 'agent-test',
  hostname: 'agent-test.example.test',
  email: 'member@example.test',
  status: 'running',
  ready: true,
  plan: 'pro',
  cliUrl: 'https://agent-test.example.test/hermes/cli'
}
const TERMINAL = 'https://agent-test.example.test/hermes/tui'
const PROFILE = { sub: 'fake-user', name: 'Test Member', email: AGENT.email, groups: ['plan-pro'] }

const TERMINAL_BODY = '<input aria-label="terminal">'

/** `terminal.loads` conta as cargas do iframe. Movimento reduzido: a cor lida é a final. */
export function withAgent(app, { path = '/', width = 1280, terminalBody = TERMINAL_BODY }, run) {
  const options = {
    network: { allow: SIGNED_IN, hermes: () => json({ instances: [AGENT] }) },
    session: fakeSession({ profile: PROFILE }),
    viewport: { width, height: 812 },
    reducedMotion: 'reduce'
  }
  return withPage(app, options, async (page, net) => {
    const terminal = { loads: 0 }
    await page.route(TERMINAL, (route) => {
      terminal.loads += 1
      return route.fulfill({ contentType: 'text/html', body: terminalBody })
    })
    await page.goto(`${app.origin}${path}`)
    await page.getByRole('main').waitFor()
    await run(page, { terminal, net })
  })
}

export const button = (page, name) => page.getByRole('button', { name, exact: true })
export const isFocused = (locator) => locator.evaluate((el) => el === document.activeElement)

/** O retorno do foco acontece depois da atualização da tela. */
export async function assertFocused(locator, message) {
  const deadline = Date.now() + 2000
  while (!(await isFocused(locator)) && Date.now() < deadline) await locator.page().waitForTimeout(20)
  assert.equal(await isFocused(locator), true, message)
}

// Quando o foco entra num iframe de outro processo, o Chrome informa `body` até o iframe assumir (#68).
const BODY_LIMIT_MS = 250

/** Passar pelo `body` só vale a caminho de um iframe do escopo. Qualquer outro foco é lido na hora. */
async function readStop({ scope, limit }) {
  const viaBody = document.activeElement === document.body
  const deadline = performance.now() + limit
  while (document.activeElement === document.body && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  const el = document.activeElement
  if (el === document.body) return { inside: false, name: 'BODY' }
  const inside = Boolean(el?.closest(scope))
  const name = el?.getAttribute('aria-label') || el?.textContent?.trim() || el?.tagName
  if (viaBody && !(inside && el.tagName === 'IFRAME')) return { inside: false, name: `BODY, depois ${name}` }
  return { inside, name }
}

/** Aperta a tecla `times` vezes e diz, a cada parada, se o foco está em `selector`. */
export async function walk(page, key, times, selector) {
  const stops = []
  for (let i = 0; i < times; i += 1) {
    await page.keyboard.press(key)
    stops.push(await page.evaluate(readStop, { scope: selector, limit: BODY_LIMIT_MS }))
  }
  return stops
}

/** Deixa só o processo do iframe mais lento. Falha se ele não tiver um processo próprio. */
export async function slowFrame(page, rate) {
  const [, frame] = page.frames()
  const client = await page.context().newCDPSession(frame)
  await client.send('Emulation.setCPUThrottlingRate', { rate })
}

/** Espera as transições: no meio delas a cor lida ainda é a do estado anterior. */
const settled = (page) => page.evaluate(async () => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  await frame()
  while (document.getAnimations().length) await frame()
})

/** Contorno de foco desenhado: estilo, espessura e contraste com o fundo. */
export async function focusRing(locator) {
  await settled(locator.page())
  const ring = await locator.evaluate((el) => {
    const style = getComputedStyle(el)
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }
  })
  return { ...ring, ratio: await contrast(locator, 'outlineColor') }
}

/**
 * Contraste WCAG da cor `property` com o fundo, as duas compostas com as
 * transparências dos ancestrais. `from: 'parent'` mede contra o fundo em volta.
 */
export async function contrast(locator, property = 'color', from = 'self') {
  await settled(locator.page())
  return locator.evaluate((el, { prop, start }) => {
    const parse = (value) => {
      const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number)
      return { rgb: [r, g, b], a }
    }
    const over = (top, below) => top.rgb.map((c, i) => c * top.a + below[i] * (1 - top.a))
    const backdrop = (node) => {
      if (!node) return [255, 255, 255]
      return over(parse(getComputedStyle(node).backgroundColor), backdrop(node.parentElement))
    }
    const luminance = (rgb) => {
      const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const below = backdrop(start === 'parent' ? el.parentElement : el)
    const own = over(parse(getComputedStyle(el)[prop]), prop === 'color' ? below : backdrop(el))
    const [light, dark] = [luminance(own), luminance(below)].sort((a, b) => b - a)
    return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100
  }, { prop: property, start: from })
}

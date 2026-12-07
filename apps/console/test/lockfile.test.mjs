import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))

// Sobe a árvore como o Node: primeiro o node_modules do próprio pacote, por último o da raiz.
function isLocked(from, name) {
  let base = from
  while (base) {
    if (lock.packages[`${base}/node_modules/${name}`]) return true
    base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))
  }
  return Boolean(lock.packages[`node_modules/${name}`])
}

test('lockfile traz toda dependência opcional declarada, de qualquer plataforma', () => {
  const declared = Object.entries(lock.packages).flatMap(([from, pkg]) =>
    Object.keys(pkg.optionalDependencies ?? {}).map((name) => ({ from, name })),
  )
  assert.ok(declared.length > 0, 'nenhuma optionalDependencies lida do lockfile')
  const missing = declared.filter(({ from, name }) => !isLocked(from, name))
  assert.deepEqual(missing.map(({ from, name }) => `${from} -> ${name}`), [])
})

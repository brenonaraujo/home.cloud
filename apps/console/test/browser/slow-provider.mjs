import { createServer } from 'node:http'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' }

/**
 * Servidor local que manda os cabeçalhos e segura o corpo até `release(body)`.
 * O `fulfill` do Playwright só entrega a resposta inteira.
 */
export async function slowEndpoint() {
  const held = []
  const server = createServer((req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, CORS).end()
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' })
    res.write(' ')
    held.push(res)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    held,
    release: (body) => held.shift().end(body),
    stop() {
      server.closeAllConnections()
      return new Promise((resolve) => server.close(resolve))
    }
  }
}

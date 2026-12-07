# apps/console

Shell do membro. Control plane UI extraído de `brenon.cloud` (F1.1 / issue #3).

**Intenção:** publicar em `https://console.brenon.cloud` (Swarm + túnel, issues #4–#5). Identidade OIDC client `console` é a issue #6.

**Já roda local:** casco Vue 3 + Vite, apex = overview da conta, i18n en+pt. Preview **não** exige login (sessão fixture). Catálogo tenta o control plane e cai no fallback offline.

## Local

Node 22 ou mais novo (`engines` no `package.json`). O CI usa Node 22.

```bash
cd apps/console
npm ci
npm test
npm run dev
# http://localhost:5173/  → overview
npm run build && npm run preview
```

### Testes de navegador

`npm run test:browser` gera o próprio build de produção com o login ativo e abre no Google Chrome instalado na máquina (`playwright-core` não baixa navegador; sem Chrome, falha). O servidor fica em `127.0.0.1`, a sessão é falsa e toda a rede externa é mockada: uma requisição não prevista falha o teste. Roda no `ci.yml`, separado de `npm test`.

Voltar ao site da empresa: https://brenon.cloud/ (link absoluto). Bookmarks `/console/...` no site **não** redirecionam neste recorte (issue #8).

## Fora deste recorte

DNS, túnel, 301, OIDC live, CORS/Stripe/GATE_URL.

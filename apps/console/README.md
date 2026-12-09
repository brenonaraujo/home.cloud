# apps/console

Shell do membro. Control plane UI extraído de `brenon.cloud` (F1.1 / issue #3).

**Intenção:** publicar em `https://console.brenon.cloud` (Swarm + túnel, issues #4–#5). Identidade OIDC client `console` é a issue #6.

**Já roda local:** casco Vue 3 + Vite, apex = overview da conta, i18n en+pt. Catálogo tenta o control plane e cai no fallback offline.

### Modos de login

`VITE_OIDC_LIVE` escolhe o modo no build (ver `.env.example`):

| Valor | Modo | Efeito |
|-------|------|--------|
| `1` | `live` | login real com o client OIDC `console` |
| `0` | `preview` | sessão fixture, sem provedor; só para desenvolvimento |
| ausente | `live` em `console.brenon.cloud`, `unconfigured` em qualquer outro endereço | `unconfigured` não abre nenhuma rota e mostra que o login não está configurado |

O build de release não define a variável. `npm run dev` sem `.env` mostra `unconfigured`; para o preview local, `cp .env.example .env`.

### Instalação (provedor e control)

`src/config/login-env.mjs` lê quatro variáveis no build. Elas formam um conjunto:

| Variável | Padrão (nenhuma definida) | Formato |
|----------|---------------------------|---------|
| `VITE_OIDC_ISSUER` | `https://auth.brenon.cloud/application/o/console/` | `https://`, sem usuário, query nem fragmento |
| `VITE_OIDC_CLIENT_ID` | `console` | letras, dígitos, `.`, `_`, `-` (até 128) |
| `VITE_OIDC_LIVE_HOST` | `console.brenon.cloud` | hostname puro, minúsculo, sem porta |
| `VITE_CONTROL_URL` | `https://control.brenon.cloud` | só a origem `https://` (sem `/` no fim) |

Variável vazia conta como ausente. Se nenhuma for definida, valem os padrões acima, que são os de produção. Se só uma parte for definida, ou se algum valor for malformado, o login fica `unconfigured`, mesmo com `VITE_OIDC_LIVE=1`: um padrão de produção nunca completa a configuração de outra instalação. Com outro issuer, o cadastro (`signup`) não leva ao fluxo do lab. Detalhes e limites em [docs/self-hosting.md](../../docs/self-hosting.md).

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

`npm run test:browser` gera o próprio build de produção (com o login ativo, em preview ou sem a variável, conforme o caso) e abre no Google Chrome instalado na máquina (`playwright-core` não baixa navegador; sem Chrome, falha). O servidor fica em `127.0.0.1`, a sessão é falsa e toda a rede externa é mockada: uma requisição não prevista falha o teste. Roda no `ci.yml`, separado de `npm test`.

Voltar ao site da empresa: https://brenon.cloud/ (link absoluto). Bookmarks `/console/...` no site **não** redirecionam neste recorte (issue #8).

## Fora deste recorte

DNS, túnel, 301, OIDC live, CORS/Stripe/GATE_URL.

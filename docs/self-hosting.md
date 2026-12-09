# Instalação própria do console

Guia para quem quer rodar o console (`apps/console`) fora do lab. Descreve
o que o código aceita **nesta versão**: build da imagem, modos de login,
stack e entrega contínua. O que hoje é constante no código está marcado
como "fixo nesta versão"; não há como mudar sem alterar o código.

Os exemplos usam `example.test`. Nenhum valor do lab (endereços, tokens,
webhooks) deve ir para o git: segredos ficam fora do repositório.

## 1. Build da imagem

A imagem sai de `platform/spa-nginx/Dockerfile`, com o SPA como contexto
nomeado `spa`:

```bash
docker build -f platform/spa-nginx/Dockerfile \
  --build-context spa=apps/console \
  --build-arg VITE_ANALYTICS_URL=https://analytics.example.test \
  --build-arg VITE_ANALYTICS_WEBSITE_ID="00000000-0000-0000-0000-000000000000" \
  -t console:local \
  platform/spa-nginx
```

O Vite grava as variáveis `VITE_*` no bundle durante o build. Trocar o
valor depois exige um build novo.

| Variável | Onde no código | Efeito |
|----------|----------------|--------|
| `VITE_ANALYTICS_URL` | `platform/spa-nginx/Dockerfile` (build-arg), `apps/console/src/analytics.js` | Base do Umami (`<url>/script.js`). Precisa começar com `http://` ou `https://`. |
| `VITE_ANALYTICS_WEBSITE_ID` | idem | Website ID no Umami. |

Qualquer uma das duas vazia desliga a medição. O build local e o smoke
da CI não as recebem. Mesmo ligada, a medição não conta `localhost`, quem
tem Do Not Track ligado nem quem abriu o console com `?nocount=1`.

## 2. Modos de login

`VITE_OIDC_LIVE` escolhe o modo no build (`apps/console/src/config/auth.js`,
função `authMode`):

| Valor | Modo | Efeito |
|-------|------|--------|
| `1` | `live` | login real com o provedor OIDC |
| `0` | `preview` | sessão fixture, sem provedor; só para desenvolvimento |
| ausente | `live` só em `console.brenon.cloud`; `unconfigured` em qualquer outro endereço | `unconfigured` não abre nenhuma rota e mostra que o login não está configurado |

Qualquer outro valor (por exemplo `yes`) também resulta em `unconfigured`.

Pontos desta versão:

- O `Dockerfile` não declara `VITE_OIDC_LIVE` como build-arg e não copia
  `.env`. A imagem sai sem a variável: fora de `console.brenon.cloud` ela
  mostra "login não configurado".
- Para desenvolvimento local, `cp apps/console/.env.example apps/console/.env`
  liga o `preview` (`npm run dev`).
- O cliente OIDC é **fixo nesta versão** (`apps/console/src/config/auth.js`):
  issuer `https://auth.brenon.cloud/application/o/console/`, client
  `console`, fluxo de cadastro e hostname live `console.brenon.cloud`. O
  `redirect_uri` usa a origem do navegador mais `/auth/callback`. Usar
  outro provedor exige mudar essas constantes.
- A URL do control plane também é **fixa nesta versão**
  (`https://control.brenon.cloud`): constante `BASE` em
  `apps/console/src/api/billingApi.js` e `apps/console/src/api/hermesApi.js`,
  e `CONSOLE_CATALOG_URL` em `apps/console/src/api/consoleCatalogApi.js`.
  Sem acesso a ela, o catálogo cai no fallback offline.

## 3. Stack

O contrato do Swarm está em `deploy/console/stack.yml` (detalhes em
[deploy/console/README.md](../deploy/console/README.md)).

| Variável | Onde | Efeito |
|----------|------|--------|
| `CONSOLE_IMAGE_TAG` | `deploy/console/stack.yml` | Tag da imagem; padrão `dev`. Fixe em `vX.Y.Z` ou `sha-<commit>`. |

Também **fixos nesta versão** no `stack.yml`: o repositório da imagem
(`ghcr.io/brenonaraujo/home-cloud-console`), o placement no label de nó
`vserver` e a porta publicada `18082` em `mode: host`. Para outra casa,
ajuste esses três numa cópia do arquivo, sem IP no compose. O container
responde em `:8080`, com health em `/health`.

## 4. Entrega contínua

`.github/workflows/release.yml` faz o build por digest, roda smoke e
Trivy nesse digest, aponta as tags para ele e só então chama o webhook
do Portainer. Regras de versão em
[docs/adr/0003-semver-github-release.md](./adr/0003-semver-github-release.md).

| Nome | Tipo | Efeito |
|------|------|--------|
| `PORTAINER_WEBHOOK_CONSOLE` | secret do GitHub Actions | URL do webhook da stack no Portainer. Vazio faz o job `webhook` falhar. Nunca no git. |

Os build-args de analytics do release estão escritos no próprio
workflow. Num fork, troque-os pelos seus ou apague-os para desligar a
medição.

Para testar o caminho sem publicar versão nem redistribuir produção, use
o dispatch com `ensaio=true`: build, smoke e Trivy, push só da tag
`ensaio-<sha7>`, sem Release, sem `vX.Y.Z`/`latest` e sem webhook.

## 5. Analytics (opcional)

`deploy/analytics` sobe um Umami atrás de oauth2-proxy
([deploy/analytics/README.md](../deploy/analytics/README.md)). Os
scripts leem do ambiente, sem valor padrão:

| Variável | Onde | Efeito |
|----------|------|--------|
| `PORTAINER_URL` | `deploy/analytics/create-stack.sh`, `deploy/analytics/set-admin-password.sh` | Hostname público do Portainer. Precisa começar com `https://` (TLS verificado); senão o script sai com código 2. |
| `ENDPOINT_ID` | idem | Endpoint do Swarm no Portainer. |
| `SECRETS_DIR` | idem | Diretório dos arquivos de segredo. Padrão `~/.hermes/secrets`. |

```bash
export PORTAINER_URL=https://portainer.example.test
export ENDPOINT_ID=1
export SECRETS_DIR="$HOME/.config/console-secrets"
# ordem dos scripts: ver deploy/analytics/README.md
```

Sem `PORTAINER_URL` ou `ENDPOINT_ID`, os scripts saem com código 2 antes
de qualquer chamada de rede. Os arquivos que cada script lê de
`SECRETS_DIR` estão listados no começo dele, e o script para se faltar
um. A exceção é `umami-admin.password`: quando ele falta,
`set-admin-password.sh` o gera (permissão 0600) antes de gravar o hash.
`create-stack.sh` não gera nada e também para se esse arquivo faltar.
A ordem dos dois está em `deploy/analytics/README.md`.

## 6. Problemas de segurança

Ver [SECURITY.md](../SECURITY.md). Só a última release `vX.Y.Z` recebe
correção; instalações de terceiros ficam fora do escopo do relato.

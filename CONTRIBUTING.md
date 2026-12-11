# Contribuindo

Guia curto para quem quer propor uma mudança neste repositório ou numa
instalação própria baseada nele.

## Antes de codar

- Leia a ordem de documentos no [README.md](./README.md) (`SPEC.md`,
  `ARCHITECTURE.md`, `FOUNDATIONS.md`) antes de tocar em `apps/`,
  `platform/` ou `deploy/`. O contrato de cada pasta vive nesses
  documentos, não só no código.
- Abra ou comente numa issue antes de começar algo em `apps/`: o
  harness ([harness/PROJECT.md](./harness/PROJECT.md)) espera uma
  issue `ready` como ponto de partida.
- Para rodar uma instalação própria (fora do lab do dono), comece por
  [docs/self-hosting.md](./docs/self-hosting.md).

## Ambiente local

```bash
cd apps/console
cp .env.example .env     # preview local, sem login real
npm ci
npm test                 # unit
npm run build
npm run test:browser     # abre o build num Chrome local; precisa do Chrome instalado
```

`npm run test:browser` mocka toda a rede externa: uma chamada não
prevista falha o teste. Não aponte para serviços reais do lab.

## Padrões do repositório

- **Sem segredo no git.** Token, senha, client secret, URL de webhook
  e endereço interno (IP, hostname de nó, ID de stack/túnel/endpoint)
  não entram em commit, PR nem issue. Use placeholder (`<STACK_ID>`,
  `<TUNNEL_ID>`, `<NODE_IP>`, etc.) em exemplos e documentação.
- **Configuração explícita, nunca o valor do dono como padrão
  implícito de produção.** Login, catálogo, analytics e endereços de
  serviço vêm de variável de ambiente/build-arg (`VITE_*`,
  `PORTAINER_URL`, `ENDPOINT_ID`...), com um default genérico ou vazio
  — nunca um host, token ou IP fixo do lab do dono escondido no
  código.
- **Fail closed.** Configuração ausente ou malformada deve resultar em
  um estado seguro e explícito (ex.: `unconfigured`), nunca abrir sem
  autenticação ou cair silenciosamente num valor de produção.
- Copy voltada ao usuário final entra em `en` **e** `pt` (ver
  `docs/design-kit.md` para o design system do console).
- Siga o estilo dos componentes `Bc*` no console; não introduza cor ou
  tamanho de texto fora do design kit (`apps/console/test/design-kit.test.mjs`
  reprova isso).

## Pull requests

- PRs pequenos, por issue, com título objetivo. Referencie a issue
  (`Refs #N` ou `Closes #N`).
- `npm test`, `npm run build` e `npm run test:browser` (quando o PR
  toca `apps/console`) precisam passar antes do merge.
- Decisões operacionais do lab do dono (proteger o Portainer público,
  rotacionar segredo, mudar e-mail de commit, texto do console em
  produção) não são parte do PR de código: ficam marcadas como
  responsabilidade do dono na issue correspondente.

## Relatar um problema de segurança

Não abra issue pública. Siga [SECURITY.md](./SECURITY.md).

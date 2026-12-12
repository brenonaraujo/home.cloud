# deploy/lab/authentik

Authentik, o IdP (login único) da casa. Até aqui a stack existia só no
Portainer; este diretório é a primeira versão dela no git, lida por `GET`
no Portainer e sem nenhum segredo.

| Peça | Valor |
|------|-------|
| Stack Portainer | `authentik-v2`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>` (Swarm), arquivo `stack.yml` |
| Serviços | `authentik-server` (`command: server`, porta publicada `9005`→`9000`) e `authentik-worker` (`command: worker`) |
| Imagem | `ghcr.io/goauthentik/server`, versão-alvo **2026.8.7**, fixada por digest. Como chegar lá: [UPGRADE.md](./UPGRADE.md) |
| Banco | PostgreSQL **externo** à stack (instância compartilhada do lab, major 18), banco `authentik` |
| Redis | externo, usado só até a 2025.8.x. A 2025.10 tirou o Redis do Authentik |
| Volumes | `media` (ícones e marca), `custom-templates`, `certs` (só o worker) |
| Placement | um nó fixo, por `node.hostname == ${AUTHENTIK_NODE}` |

> **Há dois Authentik no lab, e um banco só.** O que atende o hostname
> público é uma instalação **fora do Portainer** (só o server, em container
> avulso num nó). A stack `authentik-v2` deste diretório roda o outro server
> e o **único worker**. Os dois servers usam o **mesmo banco** `authentik`
> do PostgreSQL compartilhado: o PostgreSQL 13 que acompanha a instalação
> avulsa não é mais usado por ela. Consequência para a atualização: os dois
> servers trocam de versão juntos, na mesma janela (um server velho contra
> o banco migrado é o pior caso). Detalhes e a decisão de manter só um
> ficam na issue privada de atualização do Authentik.

## Variáveis da stack

Ficam no ambiente da stack no Portainer (**Env**), nunca no git. A stack
é uma stack Git do Portainer apontando para este `stack.yml` (`main`), com
webhook e verificação a cada 5 minutos; os valores ficam no Env com estes
nomes. Não trocar a `AUTHENTIK_SECRET_KEY`: a nova invalidaria sessões,
tokens e segredos cifrados.

| Variável | Obrigatória | Conteúdo |
|----------|-------------|----------|
| `AUTHENTIK_SECRET_KEY` | sim | chave do Authentik, a mesma que está no ar |
| `AUTHENTIK_PG_HOST` | sim | endereço do PostgreSQL |
| `AUTHENTIK_PG_PORT` | não (5432) | porta do PostgreSQL |
| `AUTHENTIK_PG_USER` | sim | papel do banco |
| `AUTHENTIK_PG_PASSWORD` | sim | senha desse papel |
| `AUTHENTIK_PG_NAME` | não (`authentik`) | nome do banco; a volta pelo backup troca por um banco restaurado |
| `AUTHENTIK_NODE` | sim | hostname do nó do Swarm onde server e worker rodam |
| `AUTHENTIK_EXTERNAL_HOSTNAME` | sim | hostname público do IdP |
| `AUTHENTIK_IMAGE` | não (alvo 2026.8.7) | imagem da etapa em curso; ver [UPGRADE.md](./UPGRADE.md) |
| `AUTHENTIK_MEDIA_TARGET` | não (`/data/media`) | `/media` até a 2025.10; `/data/media` da 2025.12 em diante |
| `AUTHENTIK_REDIS_HOST` | só até 2025.8.x | endereço do Redis |
| `AUTHENTIK_REDIS_PORT` | não (6379) | porta do Redis |

Diferença para o que está no ar, de propósito:

- `AUTHENTIK_BOOTSTRAP_PASSWORD` saiu. Ela só vale na primeira subida de
  uma instalação nova; numa instalação existente não faz nada e deixava
  uma senha de admin no ambiente dos containers.
- Hostname do nó, endereço do banco e do Redis viraram variáveis: endereço
  interno não entra no git (ver `CONTRIBUTING.md`).

## Compatibilidade da versão-alvo (2026.8.7)

| Dependência | Na stack | Exigência | Situação |
|-------------|----------|-----------|----------|
| PostgreSQL | 18 (externo, compartilhado) | 14 ou mais desde a 2025.10 (Django 5.2); banco em `UTF8` desde a 2025.8. O compose oficial usa 16; o ambiente de desenvolvimento do próprio Authentik usa 18 | **suportado** |
| Redis | externo | não é mais usado desde a 2025.10 | remover as variáveis depois da etapa final |
| Conexões no PostgreSQL | — | sem Redis, o Authentik abre cerca de 50% mais conexões (notas da 2025.10) | conferir `max_connections` da instância compartilhada |
| Proxy na frente | — | da 2026.8 em diante, `X-Forwarded-*` só vale vindo de rede confiável (padrão: 127/8, 10/8, 172.16/12, 192.168/16) | se o proxy conectar de fora dessas faixas, definir `AUTHENTIK_LISTEN__TRUSTED_PROXY_CIDRS` |

A outra instalação (a avulsa) usa o mesmo banco PostgreSQL 18; o
PostgreSQL 13 que foi criado junto com ela não é mais o banco dela, e a
etapa de PostgreSQL 13 → 16 do roteiro de bancada não se aplica.

## Pontos em aberto (do dono)

- O worker roda como `root` e monta `/var/run/docker.sock`, como está no
  ar. Isso só serve a outposts gerenciados pela integração Docker. Se não
  houver nenhum (só o outpost embutido), tirar os dois reduz bastante o
  estrago possível de uma falha no worker.
- O banco usa um papel compartilhado da instância de PostgreSQL. Um papel
  próprio, dono só do banco `authentik`, limita o alcance de uma falha.
- Manter um server só (o da stack ou o avulso). A `authentik-v2` não pode
  simplesmente parar: o worker dela é o único da instalação.

## Aplicar

Etapa 0 do [UPGRADE.md](./UPGRADE.md) aplicada: a stack roda este
`stack.yml` como stack Git, ainda na 2025.8.4 (`AUTHENTIK_IMAGE` fixado por
digest, `AUTHENTIK_MEDIA_TARGET=/media`). As etapas 1 a 6 são só troca de
Env, e só depois de decidir como o server avulso acompanha cada etapa.

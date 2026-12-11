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

> **Há dois Authentik no lab.** O que atende o hostname público hoje é uma
> instalação **fora do Portainer** (containers avulsos num nó, com
> PostgreSQL próprio). Este diretório versiona só a stack `authentik-v2`
> do Portainer, que usa **outro banco**. O roteiro da instalação avulsa,
> ensaiado em bancada, fica no repositório privado de segurança (issue de
> atualização do Authentik). Os dois precisam chegar à mesma versão, e a
> decisão de manter só um é do dono.

## Variáveis da stack

Ficam no ambiente da stack no Portainer (**Env**), nunca no git. Hoje a
stack no ar tem os valores escritos dentro do arquivo; antes de aplicar
este `stack.yml` pela primeira vez, os valores precisam ir para o Env com
estes nomes (sem trocar nenhum: a `AUTHENTIK_SECRET_KEY` nova invalidaria
sessões, tokens e segredos cifrados).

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

A outra instalação (a avulsa) roda PostgreSQL 13: **não suportado** a
partir da 2025.10 (a imagem recusa subir: "PostgreSQL 14 or later is
required"). Lá o banco sobe de major antes da etapa 2025.10.

## Pontos em aberto (do dono)

- O worker roda como `root` e monta `/var/run/docker.sock`, como está no
  ar. Isso só serve a outposts gerenciados pela integração Docker. Se não
  houver nenhum (só o outpost embutido), tirar os dois reduz bastante o
  estrago possível de uma falha no worker.
- O banco usa um papel compartilhado da instância de PostgreSQL. Um papel
  próprio, dono só do banco `authentik`, limita o alcance de uma falha.
- Se a `authentik-v2` não tiver uso, parar a stack é mais simples que
  atualizá-la.

## Aplicar

Este PR não aplica nada. Quem aplica é o dono, pelo Portainer, etapa por
etapa, seguindo [UPGRADE.md](./UPGRADE.md).

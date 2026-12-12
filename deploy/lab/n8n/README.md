# deploy/lab/n8n

n8n do lab (`https://n8n.brenon.cloud`), atrás do SSO da casa (oauth2-proxy +
Authentik). Até aqui a stack só existia no Portainer; este `stack.yml` é o texto
do ar lido em 2026-12-11 (só GET), com os segredos trocados por variáveis e as
correções das issues #49 e #73 do repositório privado de segurança da casa
(HCS).

| Peça | Valor |
|------|-------|
| Stack Portainer | `n8n`, **stack Git** (webhook + polling 5 min; ver `../README.md`) |
| Imagem | `docker.io/n8nio/n8n:2.50.9@sha256:04712e5f…c573` (tag + digest) |
| Entrada | só o `sso` (oauth2-proxy) publica porta (`5678` → `4180`); o `server` não publica nada |
| Banco | Postgres compartilhado do lab (`<DB_HOST>:5432`), banco `n8n_db` |
| Volume | `n8n_data` (`/home/node/.n8n`: chave de cifra das credenciais) |
| Hook de SSO | config externa `n8n_sso_hook_v9`, montada em `/opt/n8n-hooks/hooks.js` |
| Placement | `node.labels.n8n == true` |

## Variáveis (Env da stack no Portainer; valores fora do git)

O arquivo usa `${VAR:?…}`: sem a variável, o deploy falha antes de subir
(fail closed). Os valores ficam no Env da stack e, no operador, em
`~/.hermes/secrets` (modo 600).

| Variável | Obrigatória | Para quê |
|----------|-------------|----------|
| `N8N_DB_HOST` | sim | host do Postgres (`DB_POSTGRESDB_HOST`) |
| `N8N_DB_PORT` | não (padrão `5432`) | porta do Postgres |
| `N8N_DB_NAME` | não (padrão `n8n_db`) | banco do n8n |
| `N8N_DB_USER` | sim | papel **próprio** do n8n, sem superusuário (HCS#73); ver `create-role.sql` |
| `N8N_DB_PASSWORD` | sim | senha desse papel |
| `N8N_OIDC_CLIENT_SECRET` | sim | client secret do provider `n8n` no Authentik (oauth2-proxy) |
| `N8N_SSO_COOKIE_SECRET` | sim | segredo do cookie do oauth2-proxy (32 bytes em base64) |

## Versão (HCS#49)

- **De/para:** `2.50.9` → `2.50.9`, agora fixada por digest no git. A 2.50.9
  já está no ar desde 2026-12-10 (HCS#29) e é a última da linha 2.x
  (`v2` no GitHub do n8n, 2026-12-10).
- **Por que não a 3.x** (`3.5.6` estável): a 3.0 é major com mudanças que
  quebram e relatório de migração próprio (nó LangChain Code removido, regras
  do Slack, Edit Image…). Pular de major exige ler o relatório de migração do
  próprio n8n contra os 34 workflows, numa cópia; fica como atualização
  planejada, não como correção de CVE.
- As falhas da HCS#49 vêm do inventário de 2026-12-09 (imagem anterior). O
  scan da 2.50.9 deve ser refeito pela vigilância antes de fechar a issue.

## Papel do banco (HCS#73)

O n8n passa a entrar no Postgres compartilhado com um papel próprio, de
privilégio mínimo (detalhes do achado na issue privada). A correção:

1. `create-role.sql` (idempotente, **executado em 2026-12-11** com `n8n_app`): cria o papel novo
   (sugestão: `n8n_app`), sem `SUPERUSER`/`CREATEDB`/`CREATEROLE`/`REPLICATION`/
   `BYPASSRLS`, dono só do `n8n_db` e de tudo no schema `public` desse banco;
   tira `CONNECT` de `PUBLIC` nesse banco. Conferência no fim: 0 objetos com
   outro dono, `papel_super = f`.
2. Use um **nome novo**: se passar o nome do papel antigo, o script o rebaixa
   (`NOSUPERUSER`), o que derruba quem mais o usa.
3. O `ALTER ROLE … PASSWORD` vai ao servidor: se o Postgres tiver
   `log_statement = ddl|all`, a senha aparece no log. Conferir antes.
4. Testado só em Postgres 18 local (descartável), com banco e objetos
   inventados: duas rodadas seguidas, o papel novo grava, não cria banco e não
   é superusuário.

## Estado (aplicado em 2026-12-11)

1. Backup do `n8n_db` (`pg_dump -Fc`) e do volume `n8n_n8n_data`, fora do git.
2. `create-role.sql` rodado como administrador do cluster com
   `n8n_user=n8n_app`: 0 objetos com outro dono, banco do `n8n_app`,
   `papel_super = f`.
3. Stack recriada como stack Git com o Env da tabela acima
   (`N8N_DB_USER=n8n_app`). O serviço temporário `copia_hcs29` saiu junto (o
   volume dele continua).
4. `N8N_OIDC_CLIENT_SECRET` (provider `n8n` no Authentik) e
   `N8N_SSO_COOKIE_SECRET` foram **rotacionados** na passagem para o Env.
5. Conferido: `/healthz` 200; `/` redireciona para o Authentik com
   `client_id=n8n`; o token endpoint aceita o secret novo; o n8n conecta como
   `n8n_app` e executa workflows (execuções `success` depois da troca).

Falta (dono): tratar o papel antigo (rebaixar ou remover) depois de conferir,
pela leitura L1 da issue privada, que nenhum outro serviço o usa.

**Volta:** reaplicar a stack com as variáveis apontando para o papel antigo.
O banco não muda de esquema nesta troca.

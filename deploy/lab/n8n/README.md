# deploy/lab/n8n

n8n do lab (`https://n8n.brenon.cloud`), atrás do SSO da casa (oauth2-proxy +
Authentik). Até aqui a stack só existia no Portainer; este `stack.yml` é o texto
do ar lido em 2026-12-11 (só GET), com os segredos trocados por variáveis e as
correções das issues #49 e #73 do repositório privado de segurança da casa
(HCS).

| Peça | Valor |
|------|-------|
| Stack Portainer | `n8n`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>` |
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

1. `create-role.sql` (idempotente, **não executado**): cria o papel novo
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

## Aplicar em produção (dono; nada disto foi feito)

1. Backup do `n8n_db` (`pg_dump`) e do volume `n8n_data` antes de tudo.
2. Rodar `create-role.sql` como administrador do cluster (instruções no topo
   do arquivo). Guardar a senha nova em `~/.hermes/secrets`.
3. No Env da stack `n8n`, criar as variáveis da tabela acima, com
   `N8N_DB_USER` = papel novo. Trocar o texto da stack por este `stack.yml`
   (isso também remove o serviço temporário `copia_hcs29`, previsto na HCS#15;
   a cópia no volume continua lá).
4. Depois do redeploy: `/healthz` 200, login pelo Authentik, um workflow de
   teste, abrir uma credencial (prova que a chave de cifra no volume segue a
   mesma).
5. Só então tratar o papel antigo (rebaixar ou remover), conferindo antes, pela
   tabela da leitura L1 da HCS#73, que nenhum outro serviço o usa.
6. Rotacionar `N8N_SSO_COOKIE_SECRET` e `N8N_OIDC_CLIENT_SECRET` ao passar
   para o Env da stack (regra da HCS#9).

**Volta:** reaplicar a stack com as variáveis apontando para o papel antigo.
O banco não muda de esquema nesta troca.

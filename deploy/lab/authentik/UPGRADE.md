# Atualização do Authentik por etapas: 2025.8.x → 2026.8.7

Roteiro para a stack `authentik-v2` deste diretório. Quem aplica é o dono,
pelo Portainer, numa janela combinada. A etapa 0 (troca do arquivo, mesma
versão) foi aplicada em 2026-12-11; as etapas 1 a 6, não.

A mesma sequência de versões vale para a outra instalação do Authentik
(a avulsa, fora do Portainer), e **ao mesmo tempo**: o server avulso usa o
mesmo banco `authentik` desta stack (ver [README.md](./README.md)). O
PostgreSQL 13 que veio com ela não é o banco dela, então a etapa de
PostgreSQL 13 → 16 do roteiro de bancada não se aplica.

## Por que por etapas

Das notas oficiais ([Upgrade authentik](https://docs.goauthentik.io/install-config/upgrade/)):

- **Não pular versão principal.** Em cada `ano.mês`, ir ao último patch
  antes de passar ao próximo. Da 2026.8 em diante a própria imagem recusa
  um banco de versão principal anterior à imediata ("Major version skips
  are not allowed") e para antes de migrar.
- **Não existe downgrade.** A volta é sempre para o backup tirado antes.
- Server, worker e qualquer outpost na **mesma versão**.

## Sequência

Últimos patches de cada versão principal em 2026-12-11 (releases do
`goauthentik/authentik`). Digest = índice multi-arch em `ghcr.io`.

| Etapa | Versão | `AUTHENTIK_IMAGE` | O que muda e pede atenção |
|---|---|---|---|
| 0 | 2025.8.4 (hoje) | `ghcr.io/goauthentik/server:2025.8.4@sha256:a10398480e7f8292dbcc27b64fe572f6abed6220bd40f4b6d28e9c12d4b78dca` | ponto de volta |
| 1 | 2025.8.6 | `ghcr.io/goauthentik/server:2025.8.6@sha256:f162a2664fc54337be65f796130443e19d038caa82be572b7d44aa8b1a895af2` | último patch da 2025.8. Redis ainda em uso |
| 2 | 2025.10.4 | `ghcr.io/goauthentik/server:2025.10.4@sha256:4b4f9ae106dbda902b836aa7a79d2f456b8302f090b862f7ad1bf268402730b2` | **sai o Redis**; PostgreSQL 14+ obrigatório; ~50% mais conexões no banco; claim `email_verified` passa a `false` |
| 3 | 2025.12.6 | `ghcr.io/goauthentik/server:2025.12.6@sha256:d4c1750e26bb7faa4d09e23305d75b54957ce4b81cee8e3acf4cc4bb8635d705` | **RBAC novo**: nome de grupo único (a migração falha se houver repetido), `Group.parent` vira `parents`, permissão só via papel; **mídia em `/data/media`**, servida em `/files/` |
| 4 | 2026.2.7 | `ghcr.io/goauthentik/server:2026.2.7@sha256:da7024c4a7136b2f0fbbae3740c5ed54633edb393b10dc4fae2cdc056b8f70a8` | `User.ak_groups` vira aviso (usar `User.groups`); filtro de grupos do provider SCIM é desativado para revisão |
| 5 | 2026.5.10 | `ghcr.io/goauthentik/server:2026.5.10@sha256:546bf46065fb95bfdc1f0b2d0f649da063399683c7feb9847c19cb2dee0c388a` | escuta em `[::]` no lugar de `0.0.0.0`; `AUTHENTIK_POSTGRESQL__CONN_OPTIONS` obsoleta. A bancada validou a 2026.5.9 (`sha256:1b666c92d20546db0a32ce20f6c37276bae50687c35e96fc6fd8c3a0d4599308`); a 2026.5.10 saiu depois e é o último patch |
| 6 | **2026.8.7 (alvo)** | padrão do `stack.yml` (`AUTHENTIK_IMAGE` vazio) | `X-Forwarded-*` só de rede confiável (`AUTHENTIK_LISTEN__TRUSTED_PROXY_CIDRS`); `hash_password` não aceita senha na linha de comando |

### Por que 2026.8.7, e não 2026.11.0

Scan da imagem (`trivy image`, linux/amd64, CRITICAL e HIGH com correção
publicada, em 2026-12-11):

| Imagem | Crítica | Alta |
|---|---|---|
| 2026.8.7 | **0** | 11 (OpenSSL e glibc do Debian 13, setuptools) |
| 2026.11.0 | **0** | as **mesmas** 11 |

A 2026.11.0 não corrige nada a mais que a 2026.8.7 hoje, é um `.0` e
traz mudanças que quebram (Base URL obrigatória, property mappings que
precisam devolver `dict`, papel somente-leitura passando a abrir o
Admin, SAML mais estrito). A 2026.8 segue com suporte com a 2026.11 no
ar. As 11 altas restantes dependem de uma imagem nova do upstream;
acompanhar o próximo patch da 2026.8 (ou da 2026.11).

Etapa opcional, depois, em janela própria: 2026.11.x. Antes dela, conferir
**System > Settings > Base URL** preenchida (ou definir
`AUTHENTIK_WEB__BASE_URL`), mappings que devolvem `None`/`dict`, e os
membros do papel *authentik Read-only*.

## Antes da janela (só leitura)

1. **Grupos com nome repetido** (a 2025.12 falha se houver). No banco
   `authentik`:
   `select name, count(*) from authentik_core_group group by name having count(*) > 1;`
   Tem de voltar vazio; se não, renomear antes.
2. **Expressões e mappings.** Procurar `ak_groups`, `group.parent` e
   permissão dada direto a usuário (sem papel).
3. **`email_verified`.** Da 2025.10 em diante o claim vem `false`. Cada
   oauth2-proxy precisa de `--insecure-oidc-allow-unverified-email=true`
   ou o IdP precisa de um scope mapping `email` que devolva
   `email_verified: true`. Sem isso o callback dá 500 e ninguém entra.
4. **Conexões.** `show max_connections;` e o uso atual na instância
   compartilhada: sem Redis o Authentik abre ~50% mais conexões.
5. **Proxy na frente.** De qual endereço o proxy/túnel conecta no
   Authentik. Fora de 127/8, 10/8, 172.16/12 e 192.168/16, preparar
   `AUTHENTIK_LISTEN__TRUSTED_PROXY_CIDRS` para a etapa 6.
6. **Outposts.** Se houver outpost além do embutido, ele sobe junto, na
   mesma versão, em cada etapa.
7. **Imagens baixadas** no nó (`docker pull` de cada linha da tabela),
   para a janela não depender da rede.
8. **Env da stack.** Os valores que hoje estão escritos no arquivo da
   stack vão para o Env com os nomes do [README.md](./README.md). A
   primeira aplicação deste `stack.yml` é a etapa 0 (mesma versão de
   hoje), só para trocar o arquivo sem mudar de versão.
9. **A outra instalação.** As duas usam o mesmo banco: o server avulso
   para (ou troca de versão) junto com esta stack em **cada** etapa. Sem
   isso, a etapa 1 em diante não começa.

## Na janela

Atalhos (no nó do Swarm, com placeholders):

```sh
srv() { docker ps -q -f name=authentik-v2_authentik-server | head -1; }
wrk() { docker ps -q -f name=authentik-v2_authentik-worker | head -1; }
```

### 1. Backup, com server e worker parados

```sh
docker service scale authentik-v2_authentik-server=0 authentik-v2_authentik-worker=0
# e o server avulso, no nó dele (mesmo banco): docker stop <SERVER_AVULSO>
# no nó do PostgreSQL compartilhado (cliente da mesma major do servidor):
docker exec <CONTAINER_POSTGRES> pg_dump -U <PG_USER> -d authentik -Fc > authentik-pre-upgrade.dump
docker exec <CONTAINER_POSTGRES> pg_dump -U <PG_USER> -d authentik -cC > authentik-pre-upgrade.sql
# no nó do Authentik: mídia e templates
docker run --rm -v authentik-v2_media:/m:ro -v "$PWD":/out alpine tar -czf /out/media-pre-upgrade.tgz -C /m .
docker run --rm -v authentik-v2_custom-templates:/t:ro -v "$PWD":/out alpine tar -czf /out/templates-pre-upgrade.tgz -C /t .
shasum -a 256 authentik-pre-upgrade.* media-pre-upgrade.tgz templates-pre-upgrade.tgz > SHA256SUMS
```

Copiar os arquivos e o `SHA256SUMS` para fora do lab antes de seguir. Um
dump que não foi restaurado em teste não é backup: restaurar o `.dump`
num banco descartável (`authentik_restore_teste`) e contar linhas de
`authentik_core_user` contra o original.

### 2. Uma etapa por vez

Para cada etapa 1 a 6, no Portainer, na stack `authentik-v2`, mudar só o
Env e atualizar a stack:

| Etapa | `AUTHENTIK_IMAGE` | `AUTHENTIK_MEDIA_TARGET` | `AUTHENTIK_REDIS_HOST` |
|---|---|---|---|
| 0 (troca do arquivo) | 2025.8.4 | `/media` | o de hoje |
| 1 | 2025.8.6 | `/media` | o de hoje |
| 2 | 2025.10.4 | `/media` | vazio |
| 3 | 2025.12.6 | `/data/media` | vazio |
| 4 | 2026.2.7 | `/data/media` | vazio |
| 5 | 2026.5.10 | `/data/media` | vazio |
| 6 | vazio (alvo 2026.8.7) | vazio (`/data/media`) | vazio |

- Na etapa 3, a mudança de `/media` para `/data/media` é só o ponto de
  montagem do **mesmo** volume `media`: não há arquivo para mover. Em
  Docker Compose (como na instalação avulsa) é `mv ./media ./data/media`
  com tudo parado.
- O Swarm troca as tasks em `stop-first` (padrão): não há duas versões
  ao mesmo tempo no banco. Conferir, depois de cada atualização, que não
  sobrou task antiga `Running`.
- Regra de proxy ou túnel que trate `/media` precisa passar a `/files`
  na etapa 3.

### 3. Verificar entre etapas (todos têm de passar para seguir)

1. **Versão:** `docker exec $(srv) ak shell -c "from authentik import VERSION; print(VERSION)"` igual à da etapa.
2. **Migrações:** `docker exec $(srv) ak showmigrations --plan | grep -c '^\[ \]'` dá `0`.
3. **Saúde:** `curl -fsS http://<NODE_IP>:9005/-/health/ready/` dá 200; server e worker `1/1` em `docker service ls`.
4. **Logs:** `docker service logs --since 10m authentik-v2_authentik-server` (e o worker) sem `"level": "error"`, `Traceback` ou `migration inconsistency`.
5. **Login:** uma conta de teste (ou a do dono) entra pela tela normal, com MFA se houver, e chega à biblioteca de apps.
6. **OIDC:** um app atrás de oauth2-proxy e um com OIDC nativo logam; o grupo exigido (`brenon-admins`/`brenon-ops`) chega no token.
7. Da etapa 3 em diante: um ícone ou logo abre (URL em `/files/`).
8. Na etapa 6: o `issuer` do discovery sai com `https://`
   (`curl -s https://<HOSTNAME>/application/o/<slug>/.well-known/openid-configuration`).

Falhou qualquer item: parar e voltar (abaixo). Não tentar a etapa
seguinte para "consertar".

### 4. Fechamento

- `ANALYZE;` no banco `authentik` (as migrações deixam estatística velha).
- Tirar `AUTHENTIK_REDIS_HOST`/`PORT` do Env e as duas linhas de Redis do
  `stack.yml` num PR seguinte.
- Guardar dump, `.sql`, mídia e templates por pelo menos 14 dias.
- Registrar na issue privada: versões, tempos reais e testes. Sem segredo.

## Volta

O Authentik não volta de versão sobre o mesmo banco. A volta é para o
estado do backup: logins, consentimentos e objetos criados depois dele
se perdem. Como o banco fica numa instância compartilhada, a volta
**não** apaga o banco migrado: restaura num banco novo e aponta a stack
para ele.

```sh
docker service scale authentik-v2_authentik-server=0 authentik-v2_authentik-worker=0
shasum -a 256 -c SHA256SUMS
docker exec <CONTAINER_POSTGRES> createdb -U <PG_USER> -T template0 -E UTF8 authentik_rollback
docker exec -i <CONTAINER_POSTGRES> pg_restore -U <PG_USER> -d authentik_rollback --no-owner --exit-on-error < authentik-pre-upgrade.dump
```

No Env da stack: `AUTHENTIK_PG_NAME=authentik_rollback`, `AUTHENTIK_IMAGE`
da etapa 0 (2025.8.4), `AUTHENTIK_MEDIA_TARGET=/media` e
`AUTHENTIK_REDIS_HOST` de volta. Atualizar a stack e repetir os testes da
seção 3. Se a mídia mudou na janela, restaurar `media-pre-upgrade.tgz`
no volume com tudo parado.

O banco `authentik` migrado fica intacto para análise. Depois, com
calma: renomear (`authentik` → `authentik_falhou`, `authentik_rollback`
→ `authentik`) e voltar `AUTHENTIK_PG_NAME` ao padrão.

## Fontes

- Upgrade: <https://docs.goauthentik.io/install-config/upgrade/>
- Notas: [2025.8](https://docs.goauthentik.io/releases/2025.8/),
  [2025.10](https://docs.goauthentik.io/releases/2025.10/),
  [2025.12](https://docs.goauthentik.io/releases/2025.12/),
  [2026.2](https://docs.goauthentik.io/releases/2026.2/),
  [2026.5](https://docs.goauthentik.io/releases/2026.5/),
  [2026.8](https://docs.goauthentik.io/releases/2026.8/),
  [2026.11](https://docs.goauthentik.io/releases/2026.11/)
- Releases e versões das dependências: `goauthentik/authentik`, tags
  `version/*` (`uv.lock`, `go.mod`, `lifecycle/container/compose.yml`).

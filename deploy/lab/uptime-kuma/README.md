# deploy/lab/uptime-kuma

Uptime Kuma, público em `uptime.brenon.cloud` pelo túnel. Refs: HCS#48.

| Peça | Valor |
|------|-------|
| Forma no ar | **container avulso** `uptime-kuma` no nó manager, recriado com os rótulos do Compose (projeto `uptime-kuma`); não é stack nem serviço Swarm |
| Imagem no ar | `louislam/uptime-kuma:2.5.13-slim` com digest (= `stack.yml`), aplicada em 2026-12-11; antes era `:beta` = 2.0.0-beta.0 |
| Porta | `3001` |
| Dados | volume `uptime-kuma` em `/app/data` |

`stack.yml` é um arquivo de **Compose** para rodar no nó.

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `louislam/uptime-kuma:beta` (2.0.0-beta.0, Node 16) | `louislam/uptime-kuma:2.5.13-slim` | última estável da linha 2. O banco já migrou para o esquema 2.x na beta.0, então ficar/voltar na 1.23.x não serve. 3.0.0 ainda é beta. `-slim` = sem Chromium e sem MariaDB embutidos: o banco no ar é SQLite (`db-config.json`) e os 12 monitores são `http`, `port` e `group` (lido do `kuma.db` só com GET), nenhum do tipo navegador |

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma. Usuários e monitores vivem no volume.

## Aplicar (dono, no nó manager, com bancada)

**Aplicado em 2026-12-11** (backup frio do volume antes; detalhes na issue
privada), pela API do Portainer, sem SSH.

1. Backup do volume `uptime-kuma` com o container **parado** (o SQLite
   precisa estar fechado).
2. No nó, nesta pasta:
   ```bash
   docker pull louislam/uptime-kuma:2.5.13-slim
   docker stop uptime-kuma && docker rm uptime-kuma   # o volume fica
   docker compose -f stack.yml -p uptime-kuma up -d
   docker logs -f uptime-kuma
   ```
3. A largada roda as migrações da 2.0-beta.0 até a 2.5 (inclui a
   agregação do histórico de heartbeats, que pode demorar com histórico
   grande). **Não interromper**: se parar no meio, restaurar o backup e
   repetir.
4. Conferir login, monitores e notificações.


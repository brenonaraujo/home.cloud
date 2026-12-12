# deploy/lab/portainer

Servidor do Portainer EE do lab. Refs: HCS#54. Par: [`../portainer-agent`](../portainer-agent/).

| Peça | Valor |
|------|-------|
| Forma no ar | **container avulso** `portainer` no nó manager, recriado com os rótulos do Compose (projeto `portainer`), não é stack |
| Imagem no ar | `portainer/portainer-ee:2.45.5` com digest (= `stack.yml`), aplicada em 2026-12-11 |
| Portas | `9443` (UI/API, TLS próprio), `8005→8000` (túnel Edge) |
| Dados | volume `portainer_data` em `/data`; socket do Docker |

`stack.yml` é um arquivo de **Compose**, não de Swarm: o Portainer não
pode recriar o próprio container.

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `portainer/portainer-ee:latest` (2.39.5 LTS) | `portainer/portainer-ee:2.45.5` (LTS) | 2.45.5 é a LTS atual (`lts` e `latest` apontam para ela); a 2.39.9 só corrige a linha velha. A 3.x é STS e major: fora |

Servidor e agente ficam **na mesma versão** (2.45.5).

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma. Licença, usuários e endpoints vivem no volume `/data`.

## Aplicar (dono, no nó manager, com bancada)

**Aplicado em 2026-12-11** (detalhes na issue privada). Como não há acesso
ao nó por SSH, a troca foi feita por um container auxiliar (`docker` CLI com o
socket do Docker) criado pela API do Portainer: ele para o servidor, copia o
banco para um backup frio, sobe a imagem nova com as mesmas portas e volumes e
volta sozinho para a versão anterior se a nova não responder. Indisponibilidade
da API: cerca de 4 s. O roteiro abaixo continua valendo para quem tem o nó.

1. Backup: *Settings → Backup* no Portainer (ou cópia do volume
   `portainer_data` com o container parado). A 2.45 migra o banco na
   largada e não volta para 2.39 sem esse backup.
2. Antes de subir: a 2.45.3 deixou de confiar em certificados da eMudhra
   (emSign). Conferir que nenhum registry/git/OIDC usado pelo Portainer
   tem cadeia eMudhra.
3. No nó, nesta pasta:
   ```bash
   docker pull portainer/portainer-ee:2.45.5
   docker stop portainer && docker rm portainer   # o volume fica
   docker compose -f stack.yml -p portainer up -d
   ```
4. Logo em seguida, o agente (`../portainer-agent`), para os dois ficarem
   iguais. Conferir `GET /api/system/version` = 2.45.5 e o endpoint do
   Swarm `up`.

A partir daí, trocar de versão = trocar a tag aqui e no agente, no mesmo PR.

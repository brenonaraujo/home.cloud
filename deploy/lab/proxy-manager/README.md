# deploy/lab/proxy-manager

Nginx Proxy Manager. Refs: HCS#39.

| Peça | Valor |
|------|-------|
| Stack Portainer | `proxy-manager`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>`, tipo **Compose** (não Swarm), editor web |
| Forma no ar | container `proxy-manager-app-1` no nó manager |
| Imagem no ar | `jc21/nginx-proxy-manager:latest` = 2.12.3 (build de 2025-03-12) |
| Portas | `80`, `443` e `81` (painel de admin) |
| Dados | binds no nó: `/etc/nginx/proxy-manager/data` → `/data`, `/etc/nginx/letsencrypt` |

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `jc21/nginx-proxy-manager:latest` (2.12.3) | `jc21/nginx-proxy-manager:2.17.1` | última estável da linha 2 (base Debian Trixie desde a 2.15) |

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma.

## Aplicar (dono, com bancada)

Nada aqui foi aplicado: este PR só versiona. Se o serviço for desligado
(decisão na HCS#39), esta pasta sai junto.

Se continuar:

1. Backup de `/etc/nginx/proxy-manager/data` e `/etc/nginx/letsencrypt`
   (container parado). A 2.13.3 traz migração de banco: voltar para
   2.12 só restaurando esse backup.
2. A 2.15 trocou a base para Debian Trixie e atualizou Certbot/Python; a
   2.17 mudou os plugins DNS EdgeDNS, Beget e Infomaniak. Conferir se
   algum certificado usa desafio DNS.
3. Atualizar a stack no Portainer com este `stack.yml` (só a linha da
   imagem muda) e puxar a imagem.
4. Conferir painel, hosts e renovação de certificados.

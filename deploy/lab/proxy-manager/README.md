# deploy/lab/proxy-manager

Nginx Proxy Manager. Refs: HCS#39.

| Peça | Valor |
|------|-------|
| Stack Portainer | `proxy-manager`, tipo **Compose** (não Swarm), **stack Git** (webhook + polling 5 min; ver `../README.md`) |
| Forma no ar | container `proxy-manager-app-1` no nó manager |
| Imagem no ar | `jc21/nginx-proxy-manager:2.17.1` (tag + digest) |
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

## Estado (aplicado em 2026-12-11)

Recriada como stack Git (Compose) com o mesmo nome; o container voltou com a
2.17.1, as migrações de banco rodaram na largada e o painel (porta 81) e a
porta 80 respondem. Backup de `/data` e `/etc/letsencrypt` feito antes, fora
do git. Nenhum certificado usa desafio DNS.

Se o serviço for desligado (decisão na issue privada), esta pasta sai junto.

Volta: restaurar `/data` do backup e reaplicar com a imagem 2.12.3.

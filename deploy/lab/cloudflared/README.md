# deploy/lab/cloudflared

Conector do túnel `home-server` da Cloudflare (a borda de todo o lab).
Refs: HCS#36.

| Peça | Valor |
|------|-------|
| Forma no ar | **stack Git** `cloudflared` (serviço `cloudflared_cloudflared`); o serviço avulso `cloudflared-tunnel` foi removido |
| Imagem no ar | `cloudflare/cloudflared:2026.12.0` (tag + digest) |
| Modo | `global` nos nós com label `core == true`, rede `host` |
| Segredo | secret Swarm externo `cf_tunnel_token` → `/run/secrets/tunnel_token` |

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `cloudflare/cloudflared:2026.8.3` | `cloudflare/cloudflared:2026.12.0` | última estável |

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma. O token é o secret `cf_tunnel_token`, que já existe no Swarm.

## Estado (aplicado em 2026-12-11)

Caminho seguido: **virar stack**. A stack Git `cloudflared` subiu ao lado do
avulso; os conectores novos registraram 4 conexões por nó; só então o
`cloudflared-tunnel` avulso foi removido. Hostnames do lab conferidos antes e
depois (todos 200), sem queda.

Mudanças daqui para a frente: PR neste arquivo → `lab-ci` → merge →
`lab-deploy` chama o webhook (`PORTAINER_WEBHOOK_CLOUDFLARED`) e faz o smoke
em `https://brenon.cloud/`. `update_config: stop-first` troca um nó por vez.

Volta: recriar o serviço avulso a partir do spec salvo pelo operador (fora do
git) e só então remover a stack.

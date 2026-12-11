# deploy/lab/cloudflared

Conector do túnel `home-server` da Cloudflare (a borda de todo o lab).
Refs: HCS#36.

| Peça | Valor |
|------|-------|
| Forma no ar | **serviço avulso** do Swarm `cloudflared-tunnel` (`docker service create`), não é stack |
| Imagem no ar | `cloudflare/cloudflared:2026.8.3` |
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

## Aplicar (dono, com bancada)

Nada aqui foi aplicado: este PR só versiona.

Dois caminhos:

- **Só a imagem, sem virar stack** (menor risco):
  `docker service update --image cloudflare/cloudflared:2026.12.0 cloudflared-tunnel`.
  `stop-first` derruba um conector por nó de cada vez; o túnel segue
  pelos outros.
- **Virar stack** (`cloudflared`, este `stack.yml`): cria o serviço
  `cloudflared_cloudflared` ao lado do avulso. Os dois conectam no mesmo
  túnel (réplicas do mesmo token). Depois de ver os conectores novos
  *healthy* no painel da Cloudflare, remover o avulso
  (`docker service rm cloudflared-tunnel`).

Conferir: conectores do túnel `home-server` saudáveis e um hostname do
lab respondendo (ex.: `grafana.brenon.cloud`).

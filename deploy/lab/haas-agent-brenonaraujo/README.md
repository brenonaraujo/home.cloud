# deploy/lab/haas-agent-brenonaraujo

Agente Hermes do dono no HaaS (`https://agent-brenonaraujo.brenon.cloud`). É a
única stack do lab com a imagem `nousresearch/hermes-agent` (leitura de
2026-12-11: serviços `_hermes` e `_cli`; o `haas-edge` é Traefik). Até aqui só
existia no Portainer; este `stack.yml` é o texto do ar lido em 2026-12-11 (só
GET), com segredos trocados por variáveis e as correções das issues #50 e
#72 do repositório privado de segurança da casa (HCS).

| Serviço | Papel |
|---------|-------|
| `hermes` | `hermes gateway run`: painel (9119, com login OIDC) e webhooks (8644) |
| `cli` | dois `ttyd` (7681 shell, 7683 TUI) e o `cli_authz.py` (7682), que o Traefik consulta (forwardAuth) antes de abrir o terminal |

| Peça | Valor |
|------|-------|
| Stack Portainer | `haas-agent-brenonaraujo`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>` |
| Rede | overlay externa `haas-net` (a mesma do `haas-edge`) |
| Volume | `haas-data` (`/opt/data`: configuração e chaves do agente) |
| Placement | `node.labels.vserver == true` |

**Quem escreve esta stack é o brenon-control** (`internal/haas/stack.go`, imagem
de `HAAS_HERMES_IMAGE`). Se o control reprovisionar o agente, ele sobrescreve
este texto. A correção durável mora lá (ver *Pendências*).

## Variáveis (Env da stack no Portainer; valores fora do git)

| Variável | Para quê |
|----------|----------|
| `HERMES_DASHBOARD_OIDC_CLIENT_SECRET` | client secret do provider `hermes-haas` no Authentik |
| `WEBHOOK_SECRET` | segredo HMAC dos webhooks do gateway |
| `HERMES_OWNER_EMAIL` | e-mail do dono do agente (não é segredo; fica fora do git por ser dado pessoal) |

Todas obrigatórias (`${VAR:?…}`): sem elas o deploy falha antes de subir.

## Mudanças em relação ao ar

### Imagem (HCS#50)

- **De:** `nousresearch/hermes-agent:latest@sha256:6e5de50a…7dc3` (v0.20.6,
  2026-08-27; `hermes` sem digest no texto, `cli` com).
- **Para:** `nousresearch/hermes-agent:v0.23.6@sha256:0baca7f8…a579b` nos dois
  serviços (tag + digest; conferido no registry em 2026-12-11).
- Por que a v0.23.6 e não a v1.0.2 (a mais nova estável, de 2026-12-11):
  - a v0.23.6 é a que a security-engineer aprovou na bancada da HCS#50
    (brotlicffi 1.2.1.0, PyJWT 2.15.1, pillow 13.0.0; corrige a
    CVE-2026-144411 do `/goal gate`; o script do `cli` sobe igual);
  - a 1.0 é major e muda contrato: webhook com `X-Webhook-Signature` (v1) passa
    a dar 401 (exige `-V2` + timestamp) e o painel passa a rodar as conversas
    no gateway (`dashboard.sessions: legacy` mantém o antigo). Mesma regra do
    n8n: não pular major com quebra sem migração. Fica como próxima atualização,
    com bancada.

### Portas (HCS#72)

- **Saem** as quatro publicações em modo host no nó `vserver`: `19119→9119`
  (`hermes`) e `7681`, `7682`, `7683` (`cli`). O login do terminal é o
  forwardAuth da borda; nenhuma porta do agente deve ser alcançável por fora
  dela (detalhes na issue privada).
- O acesso fica só pela overlay `haas-net`, atrás do Traefik da borda com
  login, como no modelo do control (`internal/haas/traefik.go`: destinos
  `<stack>_hermes:9119`, `<stack>_cli:7681/7683`, forwardAuth em
  `<stack>_cli:7682`).
- **Pré-requisito, sem ele o terminal e o painel param:** hoje a borda **não**
  usa a overlay. A config `haas-edge-wg-dynamic-v5` do Traefik aponta para o IP
  do `vserver` no túnel WireGuard, nas portas publicadas (`<VSERVER_WG_IP>:19119`,
  `:7681`, `:7683`, `:7682`). Por isso `edge-routes.yml` (nesta pasta) traz a
  mesma config com os destinos trocados para os nomes da overlay. E a overlay
  entre o manager (onde roda o Traefik) e o `vserver` precisa funcionar: é o
  teste da HCS#25, ainda aberto.

## Aplicar em produção (dono; nada disto foi feito)

Ordem pensada para ter volta em cada passo. Medida de antes e depois (HCS#72):
`https://agent-brenonaraujo.brenon.cloud/hermes/tui/` com título do processo,
`.xterm`, 2 canvas e `/hermes/tui/token` 200; painel `/hermes/` pedindo login.

1. **Rede:** rodar o teste da HCS#25 (ou equivalente) e confirmar que o
   `haas-edge_edge` alcança `haas-agent-brenonaraujo_cli:7682` pela overlay.
   Se falhar, parar: sem a overlay, tirar as portas derruba o terminal. Plano
   B, fora deste PR: manter as portas e fechar no firewall do `vserver` tudo que
   não venha do IP do manager no túnel.
2. **Borda:** criar a config Docker `haas-edge-wg-dynamic-v6` com o conteúdo de
   `edge-routes.yml` e trocar a referência na stack `haas-edge`
   (`configs:` e o `source:` do serviço `edge`). Repetir a medida. **Volta:**
   voltar a referência para a `-v5`.
3. **Imagem e portas:** no Env da stack, criar as três variáveis (valores
   atuais, lidos do texto do ar sem imprimir). Trocar o texto pela versão deste
   `stack.yml`. A troca de imagem recria as tarefas, que nascem sem as portas.
   Se preferir dois passos (como na bancada da HCS#50), aplicar primeiro só o
   `cli`, medir, depois o `hermes`. Pull de ~1,1 GB no `vserver`: conferir disco.
4. **Depois:** `docker service inspect` sem `Ports` nos dois serviços; a medida
   de antes repetida; webhook de teste no `/hermes/hooks/`.
5. **Rotacionar** `HERMES_DASHBOARD_OIDC_CLIENT_SECRET` e `WEBHOOK_SECRET` ao
   passar para o Env da stack (regra da HCS#9).

**Volta do passo 3:** texto com `latest@sha256:6e5de50a…` no serviço que
voltou; as portas declaradas só se o terminal ou o painel pararem por falta
delas. Nunca o texto original inteiro.

## Pendências (fora deste PR)

- brenon-control: `HAAS_HERMES_IMAGE` por digest (hoje `…:latest` na stack do
  control) e o modelo nunca publicar porta. Sem isso, um reprovisionamento
  desfaz #50 e #72.
- O `cli` baixa o `ttyd` 1.7.7 do GitHub a cada subida, sem conferir hash.
  Passar a conferir o sha256 (ou pôr o binário numa imagem derivada) no
  `internal/haas/cli.go`, e trazer para cá.
- Outro destino do túnel no nó `vserver` (porta 9119, fora do Swarm) segue sem
  dono identificado (HCS#72); não está nesta stack.
- Scan da v0.23.6 pela vigilância depois do deploy (sobram altas em urllib3 e
  msgpack, segundo a bancada da HCS#50).

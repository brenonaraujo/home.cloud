# deploy/lab/swarm-monitoring

Grafana + Prometheus + cAdvisor + node-exporter do Swarm do lab. Grafana
publicado em `https://grafana.brenon.cloud` (login só pelo Authentik,
formulário local desligado).

Refs: HCS#55 (`portainer/template-swarm-monitoring`), HCS#59 (`cadvisor`).

| Peça | Valor |
|------|-------|
| Stack Portainer | `swarm-monitoring`, tipo Swarm, **stack Git** (este `stack.yml`, webhook + polling 5 min; ver `../README.md`) |
| Arquivo | `stack.yml` + `grafana/*.yaml` (provisionamento) + `prometheus/prometheus.yml.example` (modelo) |
| Grafana | porta 3000 (ingress), nó manager com label `monitoring` |
| Prometheus | porta 9090 em `mode: host` só no nó dele (LAN), com `--web.enable-remote-write-receiver` para o k6 do voting-platform-mvp (`/api/v1/write`); config no nó em `/etc/prometheus` (bind) |
| cAdvisor / node-exporter | `global`, portas 8080 / 9100 em `mode: host` em todo nó |

## De → para

| Serviço | Antes (no ar) | Depois | Por quê |
|---------|---------------|--------|---------|
| grafana | `portainer/template-swarm-monitoring:grafana-9.5.2` | `grafana/grafana:13.4.0` | template parado desde 2023-05, sem tag nova: troca pela imagem upstream |
| prometheus | `portainer/template-swarm-monitoring:prometheus-v2.44.0` | `prom/prometheus:v3.13.7` | idem; 3.13 é a linha LTS do Prometheus 3 |
| cadvisor | `gcr.io/cadvisor/cadvisor:v0.47.0` | `ghcr.io/google/cadvisor:v0.61.1` | última release. O gcr.io parou na v0.55; o projeto publica no ghcr.io |
| node-exporter | `prom/node-exporter:v1.5.0` | `prom/node-exporter:v1.13.1` | fora das issues, mesma stack, de 2022 |

Todas as imagens ficam com tag fixa **e** digest (`tag@sha256:…`).

## O que a imagem do template trazia

Só dois arquivos de provisionamento do Grafana (lidos do container no ar,
copiados para `grafana/`): a fonte `Prometheus` → `http://prometheus:9090`
e o provedor de painéis em `/var/lib/grafana/dashboards`. Os dois painéis
(`container-metrics.json`, `node-metrics.json`) estão **no volume**
`grafana-data`, não na imagem, e continuam lá. Sem os arquivos de
provisionamento o Grafana apagaria os painéis provisionados na largada;
por isso eles entram como `configs` do Swarm.

A imagem do Prometheus do template não trazia nada próprio que valha: o
`prometheus.yml` dela é sobreposto pelo bind de `/etc/prometheus` do nó.
O mesmo usuário roda nas duas (`nobody` no Prometheus, `472` no Grafana),
então os volumes não precisam de `chown`.

## Divergência encontrada (texto da stack × serviço no ar)

O texto guardado no Portainer está atrás do que roda. Este `stack.yml`
segue **o que roda**:

- cAdvisor publica `8080` e node-exporter `9100` em `mode: host` (o
  Prometheus raspa por IP de nó); o texto não tinha `ports`.
- Prometheus com `--storage.tsdb.retention.time=15d` e
  `--storage.tsdb.retention.size=2GB`; o texto dizia `7d`.

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis da stack (ambiente do Portainer, sem valor no git)

| Variável | Uso |
|----------|-----|
| `GRAFANA_OAUTH_CLIENT_SECRET` | client secret do provider OIDC `grafana` no Authentik |
| `GRAFANA_USER` | admin local do Grafana. Só vale no primeiro boot do banco. Hoje a stack não define nenhuma variável (fica vazio) |
| `GRAFANA_PASSWORD` | senha desse admin. Idem |

## Estado (aplicado em 2026-12-11)

A stack foi recriada como stack Git com o mesmo nome (volumes preservados):
Grafana 13.4.0, Prometheus 3.13.7, cAdvisor 0.61.1 e node-exporter 1.13.1 no
ar. O Grafana migrou o banco na largada (4 painéis, 0 rejeitados); os alvos do
Prometheus estão `up`; `/api/health` 200 e o login redireciona para o
Authentik. `GRAFANA_OAUTH_CLIENT_SECRET` está no Env da stack.

Mudanças daqui para a frente: PR neste arquivo → `lab-ci` → merge →
`lab-deploy` chama o webhook (`PORTAINER_WEBHOOK_SWARM_MONITORING`).

Volta: restaurar o volume `swarm-monitoring_grafana-data` do backup do
operador e reaplicar a stack com as imagens antigas.

### Login OIDC depois da troca 9.5 → 13

O Grafana 13 procura a conta pelo identificador (`sub`) que o Authentik envia.
A conta criada no 9.5 não é achada por ele, e o login termina em
`Failed to create user ... user not found` no log do Grafana.

Corrigido em 2026-12-12: `GF_AUTH_OAUTH_ALLOW_INSECURE_EMAIL_LOOKUP=true` ficou
ligada só até o primeiro login, quando o Grafana achou a conta pelo e-mail e
gravou o vínculo com o `sub`. Depois a linha saiu do `stack.yml`. Se outra conta
antiga tiver o mesmo erro, repetir: ligar, a pessoa entra uma vez, desligar.
**Não deixar ligada.**

O papel no Grafana vem do grupo no Authentik
(`GF_AUTH_GENERIC_OAUTH_ROLE_ATTRIBUTE_PATH`): `brenon-admins` → Admin,
`brenon-ops` → Editor, demais → Viewer.

Ao conferir uma atualização do Grafana, fazer um login completo: o
redirecionamento para o Authentik e o `/api/health` passam mesmo com o login
quebrado.

### Riscos conhecidos da troca

- **Grafana 9.5 → 13**: o banco SQLite migra na largada (só para a
  frente; voltar = restaurar o backup do volume). Painéis com painel
  Angular (`graph`) são migrados para `timeseries` automaticamente; o
  provedor tem `allowUiUpdates: false`, então a migração vale a cada
  leitura. Testar o login OIDC: a configuração por variável segue valendo.
- **Prometheus 2.44 → 3.13**: o TSDB 2.x é lido pelo 3.x. Voltar para 2.x
  só a partir da 2.55; abaixo disso, restaurar o backup do volume
  (retenção de 15 dias: perder o histórico também é aceitável).
- **cAdvisor 0.47 → 0.61**: mesmas flags (`-logtostderr -docker_only`) e
  porta.
- **node-exporter 1.5 → 1.13**: a flag
  `--collector.filesystem.ignored-mount-points` (obsoleta) virou
  `--collector.filesystem.mount-points-exclude`, mesmo valor.

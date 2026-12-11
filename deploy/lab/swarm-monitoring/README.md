# deploy/lab/swarm-monitoring

Grafana + Prometheus + cAdvisor + node-exporter do Swarm do lab. Grafana
publicado em `https://grafana.brenon.cloud` (login só pelo Authentik,
formulário local desligado).

Refs: HCS#55 (`portainer/template-swarm-monitoring`), HCS#59 (`cadvisor`).

| Peça | Valor |
|------|-------|
| Stack Portainer | `swarm-monitoring`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>`, tipo Swarm, editor web (sem git) |
| Arquivo | `stack.yml` + `grafana/*.yaml` (provisionamento) + `prometheus/prometheus.yml.example` (modelo) |
| Grafana | porta 3000 (ingress), nó manager com label `monitoring` |
| Prometheus | sem porta publicada; config no nó em `/etc/prometheus` (bind) |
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

## Aplicar (dono, com bancada)

Nada aqui foi aplicado: este PR só versiona.

1. **Backup**: dos volumes `swarm-monitoring_grafana-data` e
   `swarm-monitoring_prometh_data` (parar o serviço ou snapshot do disco).
2. **Configs**: a stack é de editor web, e `configs.*.file` só funciona
   com o arquivo ao lado. Dois caminhos:
   - trocar a stack para *Repository* (git, `deploy/lab/swarm-monitoring/stack.yml`); ou
   - criar antes os configs no Swarm (`docker config create
     swarm-monitoring_grafana_datasources grafana/provisioning-datasources.yaml`,
     idem dashboards) e marcá-los `external: true` no YAML colado.
3. **Ambiente**: preencher `GRAFANA_OAUTH_CLIENT_SECRET` no ambiente da
   stack (sem imprimir o valor).
4. **prometheus.yml**: nada muda; a sintaxe atual (só `static_configs`)
   vale no Prometheus 3. `prometheus/prometheus.yml.example` é o modelo
   sem IPs, para reconstruir o arquivo do nó se for preciso.
5. Atualizar a stack. Conferir: `grafana.brenon.cloud` entra pelo
   Authentik e mostra os dois painéis com dados; alvos `UP` em
   *Status → Targets* do Prometheus.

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

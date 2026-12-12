# deploy/lab — stacks de infra do lab (GitOps)

Cada pasta `deploy/lab/<stack>/` guarda o `stack.yml` de uma stack de infra
do Swarm do lab (ou Compose, quando a stack é Compose no Portainer). O git é a
fonte da verdade do **texto**; os **segredos** ficam só no Env da stack no
Portainer (nunca no git).

Apps com imagem própria (GHCR) não moram aqui: cada repo de app mantém o
próprio `deploy/swarm/stack.yml` e o workflow de release dele.

## Fluxo

```mermaid
flowchart LR
  pr[PR tocando deploy/lab/x] --> ci[lab-ci: config + imagem + Trivy + segredo]
  ci -->|verde, merge squash| main[main]
  main --> cd[lab-deploy: pastas alteradas]
  cd -->|POST webhook da stack x| pt[Portainer: stack Git x]
  pt -->|git pull + redeploy| sw[Swarm]
  pt -. polling 5 min .-> main
  cd --> smoke[GET x-lab.smoke_url]
```

1. **PR** que toca `deploy/lab/**` roda `.github/workflows/lab-ci.yml`, só nas
   pastas alteradas (mudança no próprio pipeline valida todas; o Trivy roda
   nas pastas cujo `stack.yml` mudou, que é onde as imagens moram):
   - `docker stack config` (ou `docker compose config` quando `kind: compose`)
     com Env **falso**: toda `${VAR}` citada recebe um valor inventado, então
     `${VAR:?}` sem padrão não quebra a validação e nenhum segredo é lido;
   - toda imagem com **tag fixa + digest** (`repo:tag@sha256:…`), sem `latest`;
     imagem vinda de variável precisa de padrão fixado (`${IMG:-repo:tag@sha256:…}`);
   - **Trivy** em cada imagem: falha em `CRITICAL` com correção disponível;
   - **segredo literal**: chave sensível (`*SECRET*`, `*PASSWORD*`, `*TOKEN*`,
     `*API_KEY*`…) com valor que não é `${VAR}`, credencial em URL, chave
     privada, tokens conhecidos e URL de webhook do Portainer. Falso positivo
     comprovado: comentário `# lab-ci: allow-secret` na linha.
2. **Merge** em `main` roda `.github/workflows/lab-deploy.yml`: para cada pasta
   alterada, `POST` no webhook da stack, guardado no secret do repo
   `PORTAINER_WEBHOOK_<STACK>` (nome da pasta em maiúsculas, `-` vira `_`;
   ex.: `swarm-monitoring` → `PORTAINER_WEBHOOK_SWARM_MONITORING`). Secret
   ausente = aviso no run e a stack é pulada. Depois do webhook, `GET` em
   `x-lab.smoke_url` (se houver) até responder 2xx/3xx.
   Reimplantar à mão: *Actions → lab-deploy → Run workflow* com o nome da pasta.
3. **Portainer**: cada stack é *Repository* (stack Git) apontando para este
   repo, ref `refs/heads/main`, compose path `deploy/lab/<stack>/stack.yml`,
   com GitOps updates = **webhook** + **polling de 5 min** (rede de segurança
   se o webhook falhar ou o secret faltar). Repo público: sem credencial.

## Estado das stacks

| Pasta | No Portainer | Webhook no repo |
|-------|--------------|-----------------|
| `authentik` | stack Git | `PORTAINER_WEBHOOK_AUTHENTIK` |
| `cloudflared` | stack Git (o serviço avulso saiu) | `PORTAINER_WEBHOOK_CLOUDFLARED` |
| `n8n` | stack Git | `PORTAINER_WEBHOOK_N8N` |
| `proxy-manager` | stack Git (Compose) | `PORTAINER_WEBHOOK_PROXY_MANAGER` |
| `swarm-monitoring` | stack Git | `PORTAINER_WEBHOOK_SWARM_MONITORING` |
| `evolution-api` | editor web (migração pendente) | — |
| demais | ver o README da pasta | — |

## Metadados da stack

Bloco opcional no topo do `stack.yml` (extensão `x-` é ignorada pelo Docker):

```yaml
x-lab:
  kind: swarm            # swarm (padrão) | compose
  smoke_url: https://grafana.brenon.cloud/api/health   # opcional, só https
```

## Migrar uma stack de editor web para stack Git

O Portainer não converte stack de editor em stack Git: ela é recriada com o
**mesmo nome** (volumes `<stack>_<vol>` e redes externas sobrevivem).

1. Backup local (fora do git, permissão 600) do texto e do Env atuais da stack.
2. Passar todo valor secreto do texto atual para o Env (nomes das variáveis no
   README da pasta); comparar valores em memória, sem imprimir.
3. Remover a stack de editor e criar a stack Git com o mesmo nome, o Env
   preservado, webhook ligado e polling de 5 min.
4. Gravar a URL do webhook no secret do repo, direto de arquivo, sem exibir:
   `gh secret set PORTAINER_WEBHOOK_<STACK> < arquivo`.
5. Smoke no hostname público.

Serviço avulso do Swarm (sem stack) vira stack Git nova primeiro; o avulso só
sai depois que a stack nova estiver saudável.

## Regras

- Nada de IP, id de stack/endpoint, e-mail ou detalhe de falha aberta aqui
  (repo público). Isso vai para a issue privada de segurança da casa.
- Segredo só no Env da stack ou em secret do Swarm; no git, só `${VAR}`.
- Mudança de imagem = PR com a tag+digest nova; o merge implanta.

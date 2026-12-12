# deploy/lab/evolution-api

Evolution API (WhatsApp), em `https://evolution.clinicsy.app`. Refs: HCS#37.

| Peça | Valor |
|------|-------|
| Stack Portainer | `evolution-api`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>`, tipo Swarm, editor web |
| Imagem no ar | `evoapicloud/evolution-api:latest` = 2.3.7 (`/evolution/package.json`) |
| Porta | `9390→8080` (ingress) |
| Dados | volumes `evolution_instances`, `evolution_store`; PostgreSQL e Redis externos |

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `evoapicloud/evolution-api:latest` (2.3.7) | `evoapicloud/evolution-api:v2.3.8` | última estável. A 2.4.0 (ainda RC) **exige ativação de licença** no servidor da Evolution Foundation, senão a API responde 503: não é troca de patch |

## Divergência encontrada (texto da stack × serviço no ar)

O serviço no ar estava à frente do texto guardado no Portainer. Este
`stack.yml` segue o que roda em `DATABASE_SAVE_DATA_NEW_MESSAGE`,
`DATABASE_SAVE_MESSAGE_UPDATE`, `DATABASE_SAVE_DATA_CONTACTS` e
`DATABASE_SAVE_DATA_CHATS` (`true`: a instância grava conversas, contatos e
mensagens no PostgreSQL). `LOG_LEVEL` fica `error` (no ar estava `DEBUG`).

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis da stack (ambiente do Portainer, sem valor no git)

Ao aplicar este arquivo, os valores vão para o ambiente da stack; o `:?`
faz o deploy falhar se faltar algum, em vez de subir sem banco.

| Variável | Uso |
|----------|-----|
| `DATABASE_CONNECTION_URI` | URI do PostgreSQL externo (usuário, senha, host, banco `evolution_api`) |
| `CACHE_REDIS_URI` | URI do Redis externo |
| `AUTHENTICATION_API_KEY` | chave global da API (quem chama a API usa esta chave) |

## Aplicar (dono, com bancada)

Nada aqui foi aplicado: este PR só versiona.

1. Preencher as três variáveis no ambiente da stack, sem imprimir.
2. Atualizar a stack com este `stack.yml`. `order: start-first` mantém a
   instância antiga até a nova ficar saudável.
3. Conferir: instâncias `open`, envio e recebimento de mensagem.


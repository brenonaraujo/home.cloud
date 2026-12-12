# deploy/lab/portainer-agent

Agente do Portainer em todo nó Linux do Swarm. Refs: HCS#53. Par:
[`../portainer`](../portainer/).

| Peça | Valor |
|------|-------|
| Stack Portainer | `portainer-agent`, id `<STACK_ID>`, endpoint `<ENDPOINT_ID>`, tipo Swarm |
| Forma no ar | implantada do git público `portainer/templates` (`stacks/portainer-agent/docker-stack.yml`), `image: portainer/agent` sem tag |
| Porta | `9001` em `mode: host` em cada nó |

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `portainer/agent` (sem tag = `latest`, imagem de 2026-07) | `portainer/agent:2.45.5` | mesma versão do servidor (2.45.5 LTS); tag fixa e digest em vez de `latest` |

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma.

## Aplicar (dono, com bancada)

**Aplicado em 2026-12-11**: a imagem do serviço foi trocada no Swarm para a
de `stack.yml` (tag + digest), nó a nó, com `FailureAction: rollback`. A
stack no Portainer **ainda aponta** para `portainer/templates`; ela não tem
atualização automática, então não volta sozinha para `latest`. Trocar a
origem para este repositório exige apagar e recriar a stack, o que derruba o
próprio agente pelo qual o Portainer fala com o Swarm: fica para quando houver
acesso ao nó (ou um ambiente local pelo socket) como plano B.

Depois do servidor (`../portainer`), nunca antes. Como a stack aponta para
o repositório `portainer/templates`, trocar a origem para este repositório
(`deploy/lab/portainer-agent/stack.yml`) ou colar este texto no editor.
O serviço é `global`; a troca reinicia o agente nó a nó e o Portainer
perde o endpoint por alguns segundos.

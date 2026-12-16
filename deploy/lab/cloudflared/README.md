# deploy/lab/cloudflared

Conector do túnel `home-server` da Cloudflare (a borda de todo o lab).
Refs: HCS#36.

| Peça | Valor |
|------|-------|
| Forma no ar | **stack Git** `cloudflared`: `conector-1`, `conector-2`, `conector-3` e `prioridade` |
| Imagem do conector | `cloudflare/cloudflared:2026.12.0` (tag + digest) |
| Modo | **um conector ativo por vez**, na ordem dos nós; rede `host` |
| Segredo | secret Swarm externo `cf_tunnel_token` → `/run/secrets/tunnel_token` |

## Um conector ativo, na ordem dos nós

A Cloudflare não oferece peso nem ordem entre conectores do mesmo túnel: todo
conector ligado recebe tráfego. Para o tráfego entrar pelo nó mais forte, só
um conector fica ligado, e os outros dois são reserva desligada.

A ordem é a label do nó `tunel` (`1` = primeiro). Cada `conector-N` só roda no
nó com `tunel == N`. Quem liga e desliga é o serviço `prioridade`
(`prioridade.py`, roda num manager, a cada 5 s):

| Situação | O que ele faz |
|----------|---------------|
| O conector de maior prioridade está rodando há 30 s | desliga os outros |
| Nenhum conector assentado (nó caiu, conector reiniciando) | liga todos os que podem rodar; quando o de maior prioridade assentar, desliga os outros |
| Nó mais prioritário voltou | espera 5 min de nó estável, liga o conector dele, espera assentar e só então desliga o atual |
| O conector de um nó não assenta em 2 min | pula esse nó por 10 min e segue com o atual |
| Erro ao ler ou escrever na API | não mexe em nada |

"Assentado" = tarefa `running` há 30 s. O `healthcheck` do conector
(`cloudflared tunnel ready`) derruba a tarefa que perdeu a conexão com a borda,
então conector sem borda nunca assenta.

O `stack.yml` nasce com **1 réplica nos três** de propósito: sem o `prioridade`,
ou logo depois de um deploy, ficam os três ligados (estado seguro, igual ao
de antes desta mudança) e ele volta a deixar só um.

### O que muda em relação a "um conector por nó"

- Com um só conector, a queda do nó ativo tira o lab inteiro do ar até a
  reserva conectar (o tempo de o Swarm ver o nó fora, mais alguns segundos).
  Antes, o outro conector já estava ligado.
- Trocar a imagem do conector reinicia o ativo: alguns segundos sem borda.
- Só um manager pode religar a reserva. Com o manager fora, o conector que
  estiver rodando continua, mas ninguém troca de nó.

### Operação

```bash
# quem está ativo
docker service ls --filter label=lab.tunel.prioridade
docker service logs --tail 20 cloudflared_prioridade

# tirar o conector de um nó SEM queda (liga a reserva, espera, desliga este)
docker node update --label-add tunel.manutencao=true <nó>
# devolver (ele volta depois de 5 min de nó estável)
docker node update --label-rm tunel.manutencao <nó>

# mudar a ordem: trocar o número da label `tunel` nos nós
docker node update --label-add tunel=1 <nó>
```

Parar o laço sem parar a borda: `docker service scale cloudflared_prioridade=0`
(os conectores ficam como estão). Voltar a "um por nó":
`docker service scale cloudflared_conector-1=1 cloudflared_conector-2=1 cloudflared_conector-3=1`
com o laço parado.

Ao editar `prioridade.py`, suba o sufixo do config no `stack.yml`
(`cloudflared_prioridade_v1` → `_v2`): config do Swarm não muda no lugar.
Testes: `python3 deploy/lab/cloudflared/prioridade_test.py` (rodam no `lab-ci`).

## De → para

| Antes | Depois | Por quê |
|-------|--------|---------|
| `cloudflare/cloudflared:2026.8.3` | `cloudflare/cloudflared:2026.12.0` | última estável |
| `global` nos nós `core == true` (dois conectores, ambos recebendo tráfego) | um conector ativo no nó `tunel == 1`, reservas em `2` e `3` | o conector do nó pequeno saturava sob carga; a Cloudflare não prioriza conectores |

## Verificação

Imagens novas varridas com Trivy (2026-12-11, HIGH+CRITICAL). O resultado por
falha, inclusive o que ainda não tem correção, fica só na issue do repositório
privado de segurança, não aqui.

## Variáveis

Nenhuma. O token é o secret `cf_tunnel_token`, que já existe no Swarm.

## Aplicar esta mudança (uma vez)

1. Labels nos nós (`tunel=1`, `2`, `3`) antes do merge; sem elas os conectores
   novos ficam pendentes e nada muda.
2. Merge → `lab-deploy`. A stack não remove serviços sozinha: o
   `cloudflared_cloudflared` antigo (global) **continua rodando** ao lado dos
   novos.
3. Conferir que o `conector-1` registrou as 4 conexões e que os hostnames do
   lab respondem; só então remover o `cloudflared_cloudflared` antigo.

Volta: recriar o serviço global a partir do `stack.yml` anterior (git) e
escalar os conectores novos e o `prioridade` para 0.

## Estado anterior (aplicado em 2026-12-11)

Caminho seguido: **virar stack**. A stack Git `cloudflared` subiu ao lado do
avulso; os conectores novos registraram 4 conexões por nó; só então o
`cloudflared-tunnel` avulso foi removido. Hostnames do lab conferidos antes e
depois (todos 200), sem queda.

Mudanças daqui para a frente: PR neste arquivo → `lab-ci` → merge →
`lab-deploy` chama o webhook (`PORTAINER_WEBHOOK_CLOUDFLARED`) e faz o smoke
em `https://brenon.cloud/`.

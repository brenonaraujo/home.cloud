#!/usr/bin/env python3
"""Prioridade do conector do túnel: um só conector ativo, na ordem dos nós.

A Cloudflare não escolhe entre conectores do mesmo túnel (não há peso nem
ordem), e o Swarm não tem "prefira este nó". Este laço faz a ordem: mantém
ligado só o conector de maior prioridade que está de pé e liga o próximo
quando ele falha. Regras em README.md; a decisão (`decide`) é pura e tem
teste em prioridade_test.py.

Só fala com a API do Docker pelo socket local (precisa rodar num manager).
Qualquer erro de leitura ou escrita = não mexe em nada neste passo.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import quote

LABEL_PRIO = "lab.tunel.prioridade"  # label do serviço: 1 = primeiro
NODE_LABEL = "tunel"  # label do nó com o mesmo número
NODE_MAINT = "tunel.manutencao"  # "true" = tirar o conector deste nó sem queda


@dataclass(frozen=True)
class Cfg:
    settle_s: float = 30.0  # rodando há tanto tempo = assentado
    start_timeout_s: float = 120.0  # alvo que não assenta nesse prazo é pulado
    cooldown_s: float = 600.0  # por quanto tempo o pulado fica de fora
    failback_s: float = 300.0  # nó mais prioritário precisa estar bem há tanto


@dataclass
class Conn:
    name: str
    prio: int
    node_ok: bool  # nó pronto, ativo e fora de manutenção
    replicas: int  # réplicas pedidas hoje
    up_s: float  # há quanto tempo a tarefa roda (0 = não roda ou nó fora)


def decide(conns: list[Conn], now: float, mem: dict, cfg: Cfg) -> dict[str, int]:
    """Devolve {serviço: réplicas} só do que precisa mudar. `mem` guarda o
    estado entre passos (desde quando o nó está bem, alvo que não assentou)."""
    conns = sorted(conns, key=lambda c: c.prio)
    for c in conns:
        m = mem.setdefault(c.name, {})
        if c.node_ok:
            m.setdefault("ok_since", now)
        else:
            m.pop("ok_since", None)
        if c.node_ok and c.up_s >= cfg.settle_s:
            m.pop("burned_until", None)
            m.pop("wanted_since", None)

    def changes(want: dict[str, int]) -> dict[str, int]:
        cur = {c.name: c.replicas for c in conns}
        return {n: r for n, r in want.items() if cur[n] != r}

    ok = [c for c in conns if c.node_ok]
    if not ok:
        return {}  # nenhum nó de pé: não há o que decidir
    settled = [c for c in ok if c.up_s >= cfg.settle_s]
    if not settled:
        # Nenhum conector assentado: o lab está fora ou quase. Liga todos os
        # que podem rodar; quem assentar primeiro atende, a ordem volta depois.
        return changes({c.name: 1 for c in ok})
    cur = settled[0]

    target = cur
    for c in ok:
        if c.prio >= cur.prio:
            break
        m = mem[c.name]
        if m.get("burned_until", 0) > now:
            continue  # tentou há pouco e não assentou
        if c.replicas == 0 and now - m["ok_since"] < cfg.failback_s:
            continue  # nó voltou há pouco: espera ficar estável
        target = c
        break
    for c in conns:
        if c is not target:
            mem[c.name].pop("wanted_since", None)

    if target.up_s >= cfg.settle_s:
        return changes({c.name: (1 if c is target else 0) for c in conns})
    # Alvo ainda subindo: ninguém é desligado antes de ele assentar.
    m = mem[target.name]
    if now - m.setdefault("wanted_since", now) >= cfg.start_timeout_s:
        m["burned_until"] = now + cfg.cooldown_s
        m.pop("wanted_since", None)
        return {}
    return changes({target.name: 1})


# ---------------------------------------------------------------- Docker


class _UnixHTTP(http.client.HTTPConnection):
    def __init__(self, path: str, timeout: float = 10.0):
        super().__init__("docker", timeout=timeout)
        self._path = path

    def connect(self) -> None:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(self.timeout)
        s.connect(self._path)
        self.sock = s


class Docker:
    def __init__(self, sock: str = "/var/run/docker.sock"):
        self.sock = sock

    def call(self, method: str, path: str, body: dict | None = None):
        c = _UnixHTTP(self.sock)
        try:
            data = None if body is None else json.dumps(body)
            c.request(method, path, body=data, headers={"Content-Type": "application/json"})
            r = c.getresponse()
            raw = r.read()
            if r.status >= 300:
                raise RuntimeError(f"{method} {path.split('?')[0]}: HTTP {r.status} {raw[:200]!r}")
            return json.loads(raw) if raw else None
        finally:
            c.close()

    def get(self, path: str, filters: dict | None = None):
        if filters:
            path += "?filters=" + quote(json.dumps(filters))
        return self.call("GET", path)


def _ts(text: str) -> float:
    # 2026-12-12T00:50:14.652412345Z → segundos (a API manda nanossegundos)
    return datetime.strptime(text[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()


def read(d: Docker, now: float) -> tuple[list[Conn], dict[str, dict]]:
    node_ok: dict[str, bool] = {}  # número do nó → pode rodar o conector
    node_id: dict[str, str] = {}
    for n in d.get("/nodes"):
        labels = n["Spec"].get("Labels") or {}
        num = labels.get(NODE_LABEL)
        if not num:
            continue
        node_id[num] = n["ID"]
        node_ok[num] = (
            n["Status"]["State"] == "ready"
            and n["Spec"]["Availability"] == "active"
            and labels.get(NODE_MAINT) != "true"
        )
    conns, services = [], {}
    for s in d.get("/services", {"label": [LABEL_PRIO]}):
        spec = s["Spec"]
        num = spec["Labels"][LABEL_PRIO]
        ok = node_ok.get(num, False)
        up = 0.0
        if ok:
            tasks = d.get("/tasks", {"service": [spec["Name"]], "desired-state": ["running"]})
            for t in tasks:
                if t["Status"]["State"] == "running" and t.get("NodeID") == node_id[num]:
                    up = max(up, now - _ts(t["Status"]["Timestamp"]))
        replicas = int(spec["Mode"]["Replicated"].get("Replicas", 1))
        conns.append(Conn(spec["Name"], int(num), ok, replicas, up))
        services[spec["Name"]] = s
    return conns, services


def apply(d: Docker, services: dict[str, dict], want: dict[str, int]) -> None:
    for name, replicas in want.items():
        s = d.call("GET", f"/services/{services[name]['ID']}")  # versão fresca
        spec = s["Spec"]
        spec["Mode"]["Replicated"]["Replicas"] = replicas
        d.call("POST", f"/services/{s['ID']}/update?version={s['Version']['Index']}", spec)


def log(**kv) -> None:
    kv["ts"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(json.dumps(kv, ensure_ascii=False, sort_keys=True), flush=True)


def main() -> int:
    env = os.environ.get
    cfg = Cfg(
        settle_s=float(env("PRIORIDADE_SETTLE_S", "30")),
        start_timeout_s=float(env("PRIORIDADE_START_TIMEOUT_S", "120")),
        cooldown_s=float(env("PRIORIDADE_COOLDOWN_S", "600")),
        failback_s=float(env("PRIORIDADE_FAILBACK_S", "300")),
    )
    tick = float(env("PRIORIDADE_TICK_S", "5"))
    dry = env("PRIORIDADE_DRY", "") == "1"
    d, mem, last = Docker(), {}, None
    log(evento="inicio", dry=dry, tick_s=tick, **cfg.__dict__)
    while True:
        try:
            now = time.time()
            conns, services = read(d, now)
            want = decide(conns, now, mem, cfg)
            state = [(c.name, c.node_ok, c.replicas, c.up_s >= cfg.settle_s) for c in conns]
            if want or state != last:
                log(
                    evento="muda" if want else "estado",
                    dry=dry,
                    muda=want,
                    conectores=[
                        {"nome": n, "no_ok": ok, "replicas": r, "assentado": up}
                        for n, ok, r, up in state
                    ],
                )
                last = state
            if want and not dry:
                apply(d, services, want)
        except Exception as e:  # noqa: BLE001 - qualquer erro: não mexe, tenta no próximo passo
            log(evento="erro", erro=f"{type(e).__name__}: {e}"[:300])
        time.sleep(tick)


if __name__ == "__main__":
    sys.exit(main())

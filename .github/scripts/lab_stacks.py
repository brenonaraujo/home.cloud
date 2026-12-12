#!/usr/bin/env python3
"""Ferramentas do GitOps de deploy/lab (usadas por lab-ci.yml e lab-deploy.yml).

Sem dependências fora da stdlib. Subcomandos:

  changed --base SHA --head SHA [--all-on-tooling] [--stack-file-only]
      JSON com as stacks (pastas deploy/lab/<x>/ com stack.yml) tocadas no diff.
      Com --all-on-tooling, mudança no próprio pipeline devolve todas.
      Com --stack-file-only, só conta stack.yml (é onde as imagens moram:
      mudança só em doc/config não pede Trivy).
  matrix STACK...
      JSON para `strategy.matrix.include`: name, kind, secret, smoke_url.
  fake-env STACK
      Linhas KEY=valor-falso para cada ${VAR} citada no stack.yml.
  check-images RENDERED_YML
      Falha se alguma imagem não tiver tag fixa + digest (ou usar latest).
      Com --list, imprime as referências por digest (JSON) para o Trivy.
  check-secrets STACK_DIR...
      Falha se achar segredo literal nos arquivos da pasta.

Metadados opcionais no topo do stack.yml (extensão ignorada pelo Docker):

  x-lab:
    kind: compose          # swarm (padrão) | compose
    smoke_url: https://...  # GET depois do webhook (opcional)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

LAB = Path("deploy/lab")
TOOLING = (
    ".github/workflows/lab-ci.yml",
    ".github/workflows/lab-deploy.yml",
    ".github/scripts/lab_stacks.py",
    ".github/scripts/lab_stacks_test.py",
)
STACK_NAME = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def all_stacks(root: Path = LAB) -> list[str]:
    return sorted(p.parent.name for p in root.glob("*/stack.yml"))


def secret_name(stack: str) -> str:
    return "PORTAINER_WEBHOOK_" + re.sub(r"[^A-Z0-9]", "_", stack.upper())


def stacks_from_paths(paths: list[str], root: Path = LAB) -> list[str]:
    prefix = root.as_posix().rstrip("/") + "/"
    found = set()
    for p in paths:
        if not p.startswith(prefix):
            continue
        parts = p[len(prefix):].split("/")
        if len(parts) >= 2 and (root / parts[0] / "stack.yml").is_file():
            found.add(parts[0])
    return sorted(found)


def git_changed(base: str, head: str) -> list[str]:
    if not base or set(base) == {"0"}:
        base = head + "~1"
    out = subprocess.run(
        ["git", "diff", "--name-only", f"{base}...{head}"],
        check=True, capture_output=True, text=True,
    ).stdout
    return [line for line in out.splitlines() if line]


def read_meta(stack: str, root: Path = LAB) -> dict:
    text = (root / stack / "stack.yml").read_text()
    meta = {"kind": "swarm", "smoke_url": ""}
    block = re.search(r"^x-lab:\s*\n((?:[ \t]+.*\n?)+)", text, re.M)
    if block:
        for m in re.finditer(r"^[ \t]+(kind|smoke_url):[ \t]*[\"']?([^\"'\s#]*)", block.group(1), re.M):
            meta[m.group(1)] = m.group(2)
    if meta["kind"] not in ("swarm", "compose"):
        raise SystemExit(f"{stack}: x-lab.kind inválido: {meta['kind']!r}")
    if meta["smoke_url"] and not meta["smoke_url"].startswith("https://"):
        raise SystemExit(f"{stack}: x-lab.smoke_url precisa ser https://")
    return meta


def matrix(stacks: list[str], root: Path = LAB) -> list[dict]:
    rows = []
    for s in stacks:
        if not STACK_NAME.match(s) or not (root / s / "stack.yml").is_file():
            raise SystemExit(f"stack desconhecida: {s!r}")
        rows.append({"name": s, "secret": secret_name(s), **read_meta(s, root)})
    return rows


VAR_REF = re.compile(r"(?<!\$)\$\{([A-Za-z_][A-Za-z0-9_]*)")


IMAGE_DEFAULT = re.compile(r"^\s*image:\s*[\"']?\$\{([A-Za-z_][A-Za-z0-9_]*):?-", re.M)


def fake_env(text: str) -> dict[str, str]:
    # Variável de imagem com padrão fica sem valor: o CI confere o padrão do git.
    keep_default = set(IMAGE_DEFAULT.findall(text))
    names = sorted(set(VAR_REF.findall(text)) - keep_default)
    return {name: f"ci-fake-{name.lower()}" for name in names}


IMAGE_LINE = re.compile(r"^\s*image:\s*[\"']?([^\"'\s#]+)", re.M)
PINNED = re.compile(
    r"^(?P<repo>[a-z0-9][a-z0-9._/-]*(?::[0-9]+)?(?:/[a-z0-9._/-]+)?)"
    r":(?P<tag>[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})"
    r"@(?P<digest>sha256:[0-9a-f]{64})$"
)


def check_images(text: str) -> tuple[list[str], list[str]]:
    """Devolve (erros, referências repo@digest)."""
    errors, refs = [], []
    images = IMAGE_LINE.findall(text)
    if not images:
        errors.append("nenhuma imagem encontrada")
    for img in images:
        m = PINNED.match(img)
        if not m:
            errors.append(f"{img}: use tag fixa + digest (repo:tag@sha256:...)")
            continue
        if m.group("tag") == "latest":
            errors.append(f"{img}: tag latest não vale, mesmo com digest")
            continue
        refs.append(f"{m.group('repo')}@{m.group('digest')}")
    return errors, sorted(set(refs))


# --- segredo literal -------------------------------------------------------

SECRET_KEY = re.compile(r"(?i)(secret|passw(or)?d|token|api[_-]?key|private[_-]?key|credential)")
KV = re.compile(r"""^\s*(?:-\s*)?["']?(--?)?([A-Za-z0-9_.-]+)["']?\s*[:=]\s*(.*?)\s*$""")
URL_CRED = re.compile(r"[a-z][a-z0-9+.-]*://[^/\s:@]+:([^@\s]+)@", re.I)
PATTERNS = [
    ("chave privada", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("token GitHub", re.compile(r"\b(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}")),
    ("chave AWS", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("token Slack", re.compile(r"\bxox[abposr]-[A-Za-z0-9-]{10,}")),
    ("JWT/token base64", re.compile(r"\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{10,}|\beyJ[A-Za-z0-9+/=]{80,}")),
    ("webhook Portainer", re.compile(r"/api/(stacks|endpoints)/webhooks/[0-9a-f-]{36}")),
]
ALLOW = "lab-ci: allow-secret"
TEXT_SUFFIXES = {".yml", ".yaml", ".env", ".sql", ".sh", ".conf", ".json", ".toml", ".ini", ".txt", ".example", ".js", ".py", ""}


def _is_reference(value: str) -> bool:
    v = value.strip().strip("\"'").strip()
    if not v or v in ("|", ">", "-", "...", "***", "true", "false", "null", "~"):
        return True
    if v.startswith(("${", "$$", "/run/secrets/", "/var/run/secrets/", "<", "#")):
        return True
    if re.match(r"https?://", v) and not URL_CRED.search(v):
        # endereço (ex.: TOKEN_URL do OIDC); credencial em URL é pega à parte
        return True
    if re.fullmatch(r"\$[A-Za-z_][A-Za-z0-9_]*", v):
        return True
    if re.fullmatch(r"[A-Za-z0-9_.-]*(secret|token|password|key)s?[A-Za-z0-9_.-]*", v, re.I) and "_" in v and len(v) < 40:
        # nome de secret/variável (ex.: cf_tunnel_token), não valor
        return True
    return False


def find_secrets(path: Path) -> list[str]:
    hits = []
    try:
        lines = path.read_text(errors="replace").splitlines()
    except OSError:
        return hits
    sql_or_md = path.suffix in (".md", ".sql")
    for n, line in enumerate(lines, 1):
        if ALLOW in line:
            continue
        where = f"{path}:{n}"
        for label, rx in PATTERNS:
            if rx.search(line):
                hits.append(f"{where}: {label}")
        for m in URL_CRED.finditer(line):
            if not _is_reference(m.group(1)):
                hits.append(f"{where}: credencial em URL")
        if sql_or_md:
            continue
        stripped = line.lstrip()
        if stripped.startswith("#"):
            continue
        m = KV.match(line)
        if m and SECRET_KEY.search(m.group(2)) and not m.group(2).lower().endswith(("_file", "-file")):
            value = re.sub(r"\s+#.*$", "", m.group(3))
            if not _is_reference(value):
                hits.append(f"{where}: valor literal em {m.group(2)}")
    return hits


def scan_dir(d: Path) -> list[str]:
    hits = []
    for p in sorted(d.rglob("*")):
        if p.is_file() and (p.suffix in TEXT_SUFFIXES or p.suffix == ".md"):
            hits += find_secrets(p)
    return hits


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("changed")
    c.add_argument("--base", default="")
    c.add_argument("--head", default="HEAD")
    c.add_argument("--all-on-tooling", action="store_true")
    c.add_argument("--stack-file-only", action="store_true")
    m = sub.add_parser("matrix")
    m.add_argument("stacks", nargs="*")
    f = sub.add_parser("fake-env")
    f.add_argument("stack")
    f.add_argument("--root", default=str(LAB))
    i = sub.add_parser("check-images")
    i.add_argument("rendered")
    i.add_argument("--list", action="store_true")
    s = sub.add_parser("check-secrets")
    s.add_argument("dirs", nargs="+")
    a = ap.parse_args(argv)

    if a.cmd == "changed":
        paths = git_changed(a.base, a.head)
        if a.stack_file_only:
            paths = [p for p in paths if p.endswith("/stack.yml")]
        if a.all_on_tooling and any(p in TOOLING for p in paths):
            print(json.dumps(all_stacks(LAB)))
        else:
            print(json.dumps(stacks_from_paths(paths, LAB)))
        return 0
    if a.cmd == "matrix":
        print(json.dumps(matrix(a.stacks)))
        return 0
    if a.cmd == "fake-env":
        for k, v in fake_env((Path(a.root) / a.stack / "stack.yml").read_text()).items():
            print(f"{k}={v}")
        return 0
    if a.cmd == "check-images":
        errors, refs = check_images(Path(a.rendered).read_text())
        for e in errors:
            print(f"::error::{e}", file=sys.stderr)
        if a.list:
            print(json.dumps(refs))
        return 1 if errors else 0
    if a.cmd == "check-secrets":
        hits = []
        for d in a.dirs:
            hits += scan_dir(Path(d))
        for h in hits:
            # só o local, nunca o valor
            print(f"::error::segredo literal? {h}", file=sys.stderr)
        return 1 if hits else 0
    return 2


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env bash
# Test for promote-tags.sh against a local registry:2 (http, localhost only).
# No credentials: GH_TOKEN/GH_ACTOR are unset here.
#   docker run -d --rm -p 15000:5000 registry:2.8.3@sha256:<digest>
#   REGISTRY=localhost:15000 bash .github/scripts/promote-tags.test.sh
set -euo pipefail
unset GH_TOKEN GH_ACTOR
export REGISTRY="${REGISTRY:-localhost:5000}" SCHEME=http IMAGE_NAME="test/promote-$$-${RANDOM}"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/promote-tags.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
BASE="http://${REGISTRY}/v2/${IMAGE_NAME}"
OCI=application/vnd.oci.image.manifest.v1+json

fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
sha() { { sha256sum "$1" 2>/dev/null || shasum -a 256 "$1"; } | cut -d' ' -f1; }
size() { wc -c < "$1" | tr -d ' '; }

wait_registry() {
  local _
  for _ in $(seq 1 30); do
    curl -fsS -o /dev/null "http://${REGISTRY}/v2/" && return 0
    sleep 1
  done
  fail "registry not reachable at ${REGISTRY}"
}

blob() {
  local f="$1" d loc sep='?'
  d="sha256:$(sha "$f")"
  loc="$(curl -fsS -X POST -D - -o /dev/null "${BASE}/blobs/uploads/" \
    | tr -d '\r' | awk 'tolower($1) == "location:" {print $2}')"
  case "$loc" in http*) ;; *) loc="http://${REGISTRY}${loc}" ;; esac
  case "$loc" in *\?*) sep='&' ;; esac
  curl -fsS -o /dev/null -X PUT -H 'Content-Type: application/octet-stream' \
    --data-binary "@$f" "${loc}${sep}digest=${d}"
  echo "$d"
}

# Pushes a distinct one-layer OCI image by digest (no tag), like the build job.
image() {
  local n="$1" cfg="$WORK/$1.cfg" lay="$WORK/$1.tar" man="$WORK/$1.json" c l
  printf 'layer %s\n' "$n" > "$lay"
  printf '{"architecture":"amd64","os":"linux","config":{"Labels":{"t":"%s"}},"rootfs":{"type":"layers","diff_ids":["sha256:%s"]}}' \
    "$n" "$(sha "$lay")" > "$cfg"
  c="$(blob "$cfg")"
  l="$(blob "$lay")"
  printf '{"schemaVersion":2,"mediaType":"%s","config":{"mediaType":"application/vnd.oci.image.config.v1+json","digest":"%s","size":%s},"layers":[{"mediaType":"application/vnd.oci.image.layer.v1.tar","digest":"%s","size":%s}]}' \
    "$OCI" "$c" "$(size "$cfg")" "$l" "$(size "$lay")" > "$man"
  curl -fsS -o /dev/null -X PUT -H "Content-Type: ${OCI}" --data-binary "@$man" \
    "${BASE}/manifests/sha256:$(sha "$man")"
  echo "sha256:$(sha "$man")"
}

# Digest behind a tag, or "ausente".
at() {
  local code
  code="$(curl -sS -I -o /dev/null -D "$WORK/at.hdr" -w '%{http_code}' \
    -H "Accept: ${OCI}" "${BASE}/manifests/$1")"
  if [ "$code" = 404 ]; then echo ausente; return 0; fi
  tr -d '\r' < "$WORK/at.hdr" | awk 'tolower($1) == "docker-content-digest:" {print $2}'
}

expect_at() { [ "$(at "$1")" = "$2" ] || fail "$1 is $(at "$1"), expected $2"; }
run() { DIGEST="$1" bash "$SCRIPT" "${@:2}" 2>&1 | tee "$WORK/out"; }

wait_registry
A="$(image a)"
B="$(image b)"
[ "$A" != "$B" ] || fail "A and B must differ"
echo "A=${A}"
echo "B=${B}"

run "$A" promote v0.0.1 >/dev/null || fail "v0.0.1 = A should pass"
expect_at v0.0.1 "$A"
ok "v0.0.1 -> A"

if run "$B" promote sha-bbbbbbb v0.0.1; then fail "promoting B as v0.0.1 should fail"; fi
grep -q 'tag=v0.0.1 .*decisão=recusa$' "$WORK/out" || fail "no recusa line"
if grep -q '^tagged' "$WORK/out"; then fail "a PUT ran before the refusal"; fi
expect_at v0.0.1 "$A"
expect_at sha-bbbbbbb ausente
ok "B as v0.0.1 fails, no PUT (sha-bbbbbbb absent), v0.0.1 still A"

run "$B" check v0.0.1 || fail "check must not fail"
grep -q 'decisão=recusaria' "$WORK/out" || fail "check should log recusaria"
expect_at v0.0.1 "$A"
ok "check mode logs recusaria, exits 0, writes nothing"

run "$A" promote v0.0.1 || fail "A again as v0.0.1 should pass"
grep -q 'tag=v0.0.1 .*decisão=igual' "$WORK/out" || fail "no igual line"
expect_at v0.0.1 "$A"
ok "A again as v0.0.1 passes"

run "$A" promote v0.0.2 sha-aaaaaaa latest || fail "new tag should pass"
expect_at v0.0.2 "$A"
expect_at latest "$A"
ok "new tag v0.0.2 passes"

run "$B" promote sha-bbbbbbb latest || fail "movable tags should move"
expect_at latest "$B"
expect_at v0.0.2 "$A"
ok "latest and sha-* move"

[ "$(DIGEST='' bash "$SCRIPT" latest-semver)" = v0.0.2 ] || fail "latest-semver should be v0.0.2"
ok "latest-semver is v0.0.2"

# A stub on localhost answers HEAD with 401/403/429/500, or 200 without digest.
STUB_PORT="${STUB_PORT:-15099}"
python3 -c '
import http.server, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self):
        tag = self.path.rsplit("/", 1)[-1]
        self.send_response(200 if tag == "nodigest" else int(tag[1:]))
        self.end_headers()
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
' "$STUB_PORT" &
STUB_PID=$!
disown "$STUB_PID"
trap 'kill "$STUB_PID" 2>/dev/null; rm -rf "$WORK"' EXIT
sleep 1
for t in s401 s403 s429 s500 nodigest; do
  if REGISTRY="127.0.0.1:${STUB_PORT}" DIGEST="$A" bash "$SCRIPT" check "$t" 2>"$WORK/err"; then
    fail "HEAD ${t} should fail"
  fi
  grep -qE 'unexpected status|no Docker-Content-Digest' "$WORK/err" || fail "${t}: $(cat "$WORK/err")"
done
ok "401, 403, 429, 500 and missing digest fail"

if REGISTRY=example.com DIGEST="$A" bash "$SCRIPT" check v0.0.1 2>/dev/null; then
  fail "http outside localhost should be refused"
fi
ok "http refused outside localhost"
echo "all promote-tags tests passed"

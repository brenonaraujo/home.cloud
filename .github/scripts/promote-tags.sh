#!/usr/bin/env bash
# Points tags at a digest already built and tested, without rewriting a version.
#   promote-tags.sh promote <tag>...  checks every tag first; PUT only if all pass
#   promote-tags.sh check <tag>...    read only: logs the decision ("recusaria")
#   promote-tags.sh latest-semver     prints the highest vX.Y.Z in the registry
# Env: REGISTRY (host[:port]), IMAGE_NAME, DIGEST. SCHEME=https; http only for
# localhost (tests). GH_TOKEN + GH_ACTOR are traded for a bearer: token in a 0600
# file (--netrc-file), bearer in another (-H @file), never in argv. No set -x.
# Decision: nova (404), igual (same digest), move (other digest on latest, sha-*,
# ensaio-*), recusa (other digest on any other tag). Other status, or no
# Docker-Content-Digest, fails.
set -euo pipefail
umask 077

MOVABLE_RE='^(latest|sha-.+|ensaio-.+)$'
SEMVER_RE='^v[0-9]+\.[0-9]+\.[0-9]+$'
TAG_RE='^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$'
ACCEPT='application/vnd.oci.image.manifest.v1+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.docker.distribution.manifest.list.v2+json'
AUTH=()

die() { echo "::error::$*" >&2; exit 1; }
header() { tr -d '\r' < "$1" | awk -v h="$2" 'tolower($1) == h":" {print $2}' | tail -1; }
sha256() { { sha256sum "$1" 2>/dev/null || shasum -a 256 "$1"; } | cut -d' ' -f1; }
reg() { curl -sS ${AUTH[@]+"${AUTH[@]}"} "$@"; }

setup() {
  : "${REGISTRY:?REGISTRY is required}" "${IMAGE_NAME:?IMAGE_NAME is required}"
  SCHEME="${SCHEME:-https}"
  case "$SCHEME" in
    https) ;;
    http) [[ "$REGISTRY" =~ ^(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]] || die "http only for localhost" ;;
    *) die "invalid SCHEME" ;;
  esac
  WORK="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/promote.XXXXXX")"
  trap 'rm -rf "$WORK"' EXIT
  BASE="${SCHEME}://${REGISTRY}/v2/${IMAGE_NAME}"
  if [ -n "${GH_TOKEN:-}" ]; then login; fi
}

login() {
  : "${GH_ACTOR:?GH_ACTOR is required with GH_TOKEN}"
  local netrc="$WORK/netrc" hdr="$WORK/auth.hdr"
  printf 'machine %s login %s password %s\n' "${REGISTRY%%:*}" "$GH_ACTOR" "$GH_TOKEN" > "$netrc"
  unset GH_TOKEN
  curl -fsS --netrc-file "$netrc" \
    "${SCHEME}://${REGISTRY}/token?scope=repository:${IMAGE_NAME}:pull,push" \
    | jq -er '"Authorization: Bearer " + .token' > "$hdr"
  rm -f "$netrc"
  # stderr: stdout is data (latest-semver is read with $(...)).
  if [ -n "${GITHUB_ACTIONS:-}" ]; then printf '::add-mask::%s\n' "$(cut -d' ' -f3- "$hdr")" >&2; fi
  AUTH=(-H "@$hdr")
}

# Prints the digest a tag points at, or "ausente" on 404. Anything else fails.
current() {
  local tag="$1" hdrs="$WORK/head.hdr" code dig
  code="$(reg -I -o /dev/null -D "$hdrs" -w '%{http_code}' -H "Accept: ${ACCEPT}" \
    "${BASE}/manifests/${tag}")" || die "HEAD ${tag}: request failed"
  case "$code" in
    404) echo ausente; return 0 ;;
    200) ;;
    *) die "HEAD ${tag}: unexpected status ${code}" ;;
  esac
  dig="$(header "$hdrs" docker-content-digest)"
  [[ "$dig" =~ ^sha256:[a-f0-9]{64}$ ]] || die "HEAD ${tag}: no Docker-Content-Digest"
  echo "$dig"
}

decide() {
  if [ "$2" = ausente ]; then echo nova
  elif [ "$2" = "$DIGEST" ]; then echo igual
  elif [[ "$1" =~ $MOVABLE_RE ]]; then echo move
  else echo recusa; fi
}

# Checks every tag before any PUT and writes the plan ("tag decision").
check_all() {
  local mode="$1" t cur d refused=0; shift
  : > "$WORK/plan"
  for t in "$@"; do
    cur="$(current "$t")"
    d="$(decide "$t" "$cur")"
    if [ "$d" = recusa ]; then
      refused=1
      if [ "$mode" = check ]; then d=recusaria; fi
    fi
    echo "tag=${t} atual=${cur} alvo=${DIGEST} decisão=${d}"
    echo "$t $d" >> "$WORK/plan"
  done
  [ "$refused$mode" != 1promote ] || die "a fixed tag points at another digest; nothing was written"
}

fetch_manifest() {
  local hdrs="$WORK/get.hdr"
  reg -f -D "$hdrs" -o "$WORK/manifest" -H "Accept: ${ACCEPT}" "${BASE}/manifests/${DIGEST}"
  MEDIA="$(header "$hdrs" content-type)"
  [[ "$MEDIA" =~ ^application/vnd\.(oci|docker)\.[a-z0-9.+-]+$ ]] || die "unexpected Content-Type"
  [ "sha256:$(sha256 "$WORK/manifest")" = "$DIGEST" ] || die "fetched manifest does not match ${DIGEST}"
}

# Re-PUTs the exact manifest bytes, so the tag keeps the tested digest.
put_all() {
  local t d got
  fetch_manifest
  while read -r t d; do
    if [ "$d" != igual ]; then
      reg -f -o /dev/null -X PUT -H "Content-Type: ${MEDIA}" \
        --data-binary "@$WORK/manifest" "${BASE}/manifests/${t}"
      echo "tagged ${REGISTRY}/${IMAGE_NAME}:${t}"
    fi
    got="$(current "$t")"
    [ "$got" = "$DIGEST" ] || die "${t} is ${got}, expected ${DIGEST}"
    echo "verified ${REGISTRY}/${IMAGE_NAME}:${t} -> ${got}"
  done < "$WORK/plan"
}

latest_semver() {
  local url="${BASE}/tags/list?n=1000" hdrs="$WORK/list.hdr" next pages=0
  : > "$WORK/tags"
  while [ -n "$url" ] && [ "$pages" -lt 50 ]; do
    reg -f -D "$hdrs" "$url" | jq -r '.tags // [] | .[]' >> "$WORK/tags"
    next="$(tr -d '\r' < "$hdrs" | sed -nE 's/^[Ll]ink: *<(\/v2\/[^>]+)>.*rel="?next"?.*/\1/p' | tail -1)"
    url="${next:+${SCHEME}://${REGISTRY}${next}}"
    pages=$((pages + 1))
  done
  { grep -E "$SEMVER_RE" "$WORK/tags" || true; } | sed 's/^v//' \
    | sort -t. -k1,1n -k2,2n -k3,3n | tail -1 | sed 's/^/v/'
}

validate() {
  [[ "${DIGEST:-}" =~ ^sha256:[a-f0-9]{64}$ ]] || die "DIGEST must be sha256:<64 hex>"
  [ "$#" -ge 1 ] || die "no tags given"
  local t; for t in "$@"; do [[ "$t" =~ $TAG_RE ]] || die "invalid tag: ${t}"; done
}

main() {
  local cmd="${1:-}"; shift || true
  setup
  case "$cmd" in
    latest-semver) latest_semver ;;
    check | promote)
      validate "$@"
      check_all "$cmd" "$@"
      if [ "$cmd" = promote ]; then put_all; fi
      ;;
    *) die "usage: promote-tags.sh promote|check <tag>... | latest-semver" ;;
  esac
}

main "$@"

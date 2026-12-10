#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${SITE_DIR}/.." && pwd)"
MEDIA_DIR="${SITE_DIR}/public/media"

MODE="live"
LOCAL_SOURCE="false"

usage() {
  cat <<'EOF'
Usage: ./site/scripts/record-demo.sh [options]

Optional helper to record a local terminal video for reporig.dev.
Outputs demo.webm, demo.mp4, and demo-poster.png into site/public/media/.
Note: Hero.astro renders demo-poster.svg by default; do not commit video files
unless video playback is re-enabled (see .agents/references/landing-page-demo.md).

Options:
  --mode live      Interactive recording in a disposable temp repo (default).
                   Requires: asciinema, agg, ffmpeg.
  --mode cli       Automated deterministic CLI demo via Charm vhs tape.
                   Requires: vhs, ffmpeg.
  --local-source   Print local checkout install command for testing unreleased
                   changes or private repos during --mode live.
  --help, -h       Show this help message.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      if [[ $# -lt 2 ]]; then
        echo "Error: --mode requires an argument (live or cli)." >&2
        exit 1
      fi
      MODE="$2"
      shift 2
      ;;
    --mode=*)
      MODE="${1#*=}"
      shift
      ;;
    --local-source)
      LOCAL_SOURCE="true"
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown option '$1'. Run with --help for usage." >&2
      exit 1
      ;;
  esac
done

if [[ "$MODE" != "live" && "$MODE" != "cli" ]]; then
  echo "Error: Invalid --mode '$MODE'. Expected 'live' or 'cli'." >&2
  exit 1
fi

require_cmd() {
  local cmd="$1"
  local hint="$2"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required tool: $cmd" >&2
    echo "Install it with: $hint" >&2
    return 1
  fi
}

check_deps() {
  local missing=0
  if [[ "$MODE" == "live" ]]; then
    require_cmd asciinema "brew install asciinema" || missing=1
    require_cmd agg "brew install agg" || missing=1
    require_cmd ffmpeg "brew install ffmpeg" || missing=1
  else
    require_cmd vhs "brew install vhs" || missing=1
    require_cmd ffmpeg "brew install ffmpeg" || missing=1
  fi
  if [[ "$missing" -ne 0 ]]; then
    exit 1
  fi
}

check_deps

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/reporig-demo.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

FIXTURE_DIR="${TMP_DIR}/harbor-app"
mkdir -p "${FIXTURE_DIR}/src" "${MEDIA_DIR}"

cat <<'EOF' > "${FIXTURE_DIR}/package.json"
{
  "name": "harbor-app",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test"
  }
}
EOF

cat <<'EOF' > "${FIXTURE_DIR}/src/index.js"
export function greet(name) {
  return `Ready to sail, ${name}`;
}
EOF

git -C "${FIXTURE_DIR}" init -q
git -C "${FIXTURE_DIR}" config user.name "Demo Sailor"
git -C "${FIXTURE_DIR}" config user.email "demo@reporig.dev"
git -C "${FIXTURE_DIR}" add -A
git -C "${FIXTURE_DIR}" commit -q -m "chore: initial commit"

if [[ "$MODE" == "live" ]]; then
  INSTALL_CMD="npx skills add timothyjordan/reporig"
  if [[ "$LOCAL_SOURCE" == "true" ]]; then
    INSTALL_CMD="npx skills add ${REPO_ROOT}"
  fi

  cat <<EOF
========================================================================
reporig.dev Live Demo Recording (disposable repo: ${FIXTURE_DIR})
========================================================================
Suggested flow inside the recorded shell:
  1. ${INSTALL_CMD}
  2. claude
  3. Run /reporig and choose your defaults
  4. Exit Claude Code, run 'ls -la .agents', then type 'exit' to finish

When you exit the shell, this script will render:
  - ${MEDIA_DIR}/demo.webm
  - ${MEDIA_DIR}/demo.mp4
  - ${MEDIA_DIR}/demo-poster.png
========================================================================
EOF

  CAST_FILE="${TMP_DIR}/demo.cast"
  GIF_FILE="${TMP_DIR}/demo.gif"

  (cd "${FIXTURE_DIR}" && asciinema rec --cols 110 --rows 32 --idle-time-limit 2.5 "${CAST_FILE}")

  # Admiralty INT-1 palette for agg: bg,fg,palette(8)
  agg \
    --cols 110 \
    --rows 32 \
    --font-size 16 \
    --theme "0b2239,f4f8fa,071626,d94f2a,16795f,e2ac48,5ca8c7,b62684,67c7eb,f4f8fa" \
    "${CAST_FILE}" \
    "${GIF_FILE}"

  ffmpeg -y -i "${GIF_FILE}" -c:v libvpx-vp9 -b:v 0 -crf 32 -pix_fmt yuv420p "${MEDIA_DIR}/demo.webm"
  ffmpeg -y -i "${GIF_FILE}" -movflags faststart -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -crf 24 "${MEDIA_DIR}/demo.mp4"
  ffmpeg -y -i "${MEDIA_DIR}/demo.mp4" -vframes 1 "${MEDIA_DIR}/demo-poster.png"
else
  TAPE_COPY="${TMP_DIR}/demo.tape"
  sed \
    -e "s|__REPO_ROOT__|${REPO_ROOT}|g" \
    -e "s|__MEDIA_DIR__|${MEDIA_DIR}|g" \
    "${SCRIPT_DIR}/demo.tape" > "${TAPE_COPY}"

  (cd "${FIXTURE_DIR}" && vhs "${TAPE_COPY}")
  ffmpeg -y -i "${MEDIA_DIR}/demo.mp4" -vframes 1 "${MEDIA_DIR}/demo-poster.png"
fi

echo "Demo media updated in ${MEDIA_DIR}:"
ls -lh "${MEDIA_DIR}/demo.webm" "${MEDIA_DIR}/demo.mp4" "${MEDIA_DIR}/demo-poster.png"
echo "Commit and push updated media to trigger a Cloudflare Workers Static Assets rebuild (see .agents/references/landing-page-demo.md before committing video files)."

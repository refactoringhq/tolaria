#!/usr/bin/env bash
set -euo pipefail

shard="${1:-}"
shard_label="all"
base_url="${BASE_URL:-}"
default_port="$(node -e 'const { createHash } = require("node:crypto"); console.log(42000 + createHash("sha256").update(process.cwd()).digest().readUInt16BE(0) % 12000)')"
port="${PLAYWRIGHT_SMOKE_PORT:-$default_port}"

if [[ -n "$shard" ]]; then
  if [[ ! "$shard" =~ ^[1-9][0-9]*/[1-9][0-9]*$ ]]; then
    printf 'Usage: %s [shard/total]\n' "$0" >&2
    exit 2
  fi

  shard_index="${shard%%/*}"
  shard_label="${shard//\//-}"
  if [[ -z "$base_url" ]]; then
    port=$((default_port + shard_index))
  fi
fi

base_url="${base_url:-http://127.0.0.1:${port}}"
port="$(node -e 'console.log(new URL(process.argv[1]).port || "41741")' "$base_url")"

log_file="${TMPDIR:-/tmp}/tolaria-playwright-smoke-${shard_label}.log"
playwright_pid=""
session_cmd=()
if command -v setsid >/dev/null 2>&1; then
  session_cmd=(setsid)
fi

cleanup() {
  local status=$?

  if [[ -n "$playwright_pid" ]]; then
    kill -TERM -- "-${playwright_pid}" 2>/dev/null || kill -TERM "$playwright_pid" 2>/dev/null || true
    sleep 2
    kill -KILL -- "-${playwright_pid}" 2>/dev/null || kill -KILL "$playwright_pid" 2>/dev/null || true
  fi

  exit "$status"
}

trap cleanup INT TERM

mapfile -t smoke_files < <(node <<'NODE'
const fs = require('node:fs')

const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const script = packageJson.scripts && packageJson.scripts['playwright:smoke']
const prefix = 'playwright test --config playwright.smoke.config.ts '

if (!script || !script.startsWith(prefix)) {
  throw new Error('Unexpected playwright:smoke script format')
}

for (const file of script.slice(prefix.length).trim().split(/\s+/)) {
  if (file) {
    console.log(file)
  }
}
NODE
)

: > "$log_file"
playwright_args=(
  test
  --config playwright.smoke.config.ts
  "${smoke_files[@]}"
  --reporter=line
  # Each shard keeps its own output directory; with a shared one, the next shard's run wipes
  # the previous shard's failure context (error-context.md, screenshots, traces).
  --output "test-results/smoke-${shard_label}"
)

if [[ -n "$shard" ]]; then
  playwright_args+=(--shard "$shard")
fi

printf '[chunk-playwright] running %s curated smoke files on port %s' "${#smoke_files[@]}" "$port"
if [[ -n "$shard" ]]; then
  printf ' with shard %s' "$shard"
fi
printf '\n'

set +e
"${session_cmd[@]}" env CI=true BASE_URL="$base_url" PLAYWRIGHT_REUSE_SERVER="${PLAYWRIGHT_REUSE_SERVER:-}" pnpm exec playwright "${playwright_args[@]}" \
  > >(tee "$log_file") 2>&1 &
playwright_pid=$!
wait "$playwright_pid"
playwright_status=$?
playwright_pid=""
set -e

printf '[chunk-playwright] smoke %s exited with status %s\n' "$shard_label" "$playwright_status"
exit "$playwright_status"

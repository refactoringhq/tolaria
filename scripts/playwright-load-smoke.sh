#!/usr/bin/env bash
# Runs the palette and new-note title smoke files the way a loaded runner does (TOL-575):
# a fresh shared Vite server per try (warmed like the smoke lane's), CONCURRENCY Playwright
# processes at once, no retries, and one busy-loop process per CPU core. A try passes only
# when every process passes on the first attempt; the script exits non-zero if any try fails.
#
#   bash scripts/playwright-load-smoke.sh [tries]
#
# Env: LOAD_SMOKE_CONCURRENCY (4), LOAD_SMOKE_STRESS (1 = stress every core, 0 = no load),
# LOAD_SMOKE_WARM (1 = warm the server first, 0 = cold), LOAD_SMOKE_PORT (default: a free
# port the OS picks for each try), LOAD_SMOKE_FILES (space-separated spec files).
set -euo pipefail

tries="${1:-${LOAD_SMOKE_TRIES:-1}}"
concurrency="${LOAD_SMOKE_CONCURRENCY:-4}"
stress="${LOAD_SMOKE_STRESS:-1}"
warm="${LOAD_SMOKE_WARM:-1}"
fixed_port="${LOAD_SMOKE_PORT:-}"
port=""
base_url=""
files="${LOAD_SMOKE_FILES:-tests/smoke/example.spec.ts tests/smoke/create-edit-update-depth.spec.ts}"
log_dir="$(mktemp -d "${TMPDIR:-/tmp}/tolaria-load-smoke-XXXXXX")"
stress_pids=()
server_pid=""

for value in "$tries" "$concurrency"; do
  if [[ ! "$value" =~ ^[1-9][0-9]*$ ]]; then
    printf 'Usage: %s [tries]  (tries and LOAD_SMOKE_CONCURRENCY must be positive integers)\n' "$0" >&2
    exit 2
  fi
done

stop_server() {
  [[ -n "$server_pid" ]] || return 0
  kill -TERM -- "-${server_pid}" 2>/dev/null || kill -TERM "$server_pid" 2>/dev/null || true
  sleep 1
  kill -KILL -- "-${server_pid}" 2>/dev/null || kill -KILL "$server_pid" 2>/dev/null || true
  server_pid=""
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  for pid in "${stress_pids[@]:-}"; do
    kill -KILL "$pid" 2>/dev/null || true
  done
  stop_server
  exit "$status"
}
trap cleanup EXIT INT TERM

# The cores this process may use: nproc, capped by a cgroup CPU quota (CircleCI's Docker
# executors report the host's cores to nproc but limit the container to its resource class).
usable_cores() {
  local cores quota period
  cores="$(nproc)"
  if [[ -r /sys/fs/cgroup/cpu.max ]]; then
    read -r quota period </sys/fs/cgroup/cpu.max
  elif [[ -r /sys/fs/cgroup/cpu/cpu.cfs_quota_us ]]; then
    quota="$(cat /sys/fs/cgroup/cpu/cpu.cfs_quota_us)"
    period="$(cat /sys/fs/cgroup/cpu/cpu.cfs_period_us)"
  fi
  if [[ "${quota:-max}" =~ ^[0-9]+$ && "${period:-0}" -gt 0 ]]; then
    local limit=$(((quota + period - 1) / period))
    ((limit < cores)) && cores="$limit"
  fi
  printf '%s\n' "$cores"
}

start_stress() {
  [[ "$stress" == "1" ]] || return 0
  local cores
  cores="$(usable_cores)"
  for _ in $(seq "$cores"); do
    node -e 'for (;;) {}' &
    stress_pids+=("$!")
  done
  printf '[load-smoke] CPU stress on %s cores\n' "$cores"
}

# A fixed port can already be held on a busy runner (an outgoing connection's ephemeral port),
# so unless LOAD_SMOKE_PORT pins one, every try asks the OS for a free port.
choose_port() {
  if [[ -n "$fixed_port" ]]; then
    port="$fixed_port"
  else
    port="$(node -e '
      const server = require("node:net").createServer()
      server.listen(0, "127.0.0.1", () => {
        console.log(server.address().port)
        server.close()
      })
    ')"
  fi
  base_url="http://127.0.0.1:${port}"
  printf '[load-smoke] server on port %s\n' "$port"
}

# A fresh server per try, so every try compiles the module graph cold, as the first shards do.
start_server() {
  local deadline=$((SECONDS + 60))
  choose_port
  TOLARIA_VITE_CACHE_DIR="${log_dir}/vite-cache" \
    setsid node scripts/playwright-smoke-server.mjs "$port" >"${log_dir}/server.log" 2>&1 &
  server_pid="$!"
  until curl -fsS --max-time 5 "$base_url" >/dev/null 2>&1; do
    if ! kill -0 "$server_pid" 2>/dev/null || [[ "$SECONDS" -ge "$deadline" ]]; then
      printf '[load-smoke] server did not start at %s\n' "$base_url" >&2
      cat "${log_dir}/server.log" >&2
      return 1
    fi
    sleep 1
  done
  [[ "$warm" == "1" ]] || return 0
  # Same warm-up as the shared smoke server in .chunk/run-playwright-shards.sh.
  timeout 300 node -e '
    const { chromium } = require("@playwright/test")
    chromium.launch().then(async (browser) => {
      const page = await browser.newPage()
      await page.goto(process.argv[1], { waitUntil: "networkidle", timeout: 240000 })
      await browser.close()
    })
  ' "$base_url" || printf '[load-smoke] warm-up failed; continuing with a cold server\n' >&2
}

run_try() {
  local try="$1"
  local pids=()
  local failed=0
  # run_try is called from an `if`, where `set -e` does not apply: stop here explicitly so no
  # lane runs against a server that never started.
  if ! start_server; then
    stop_server
    return 1
  fi
  for lane in $(seq "$concurrency"); do
    # shellcheck disable=SC2086
    env CI=true BASE_URL="$base_url" PLAYWRIGHT_REUSE_SERVER=1 pnpm exec playwright test \
      --config playwright.smoke.config.ts $files --retries=0 --reporter=line \
      --output "test-results/load-smoke-${try}-${lane}" \
      >"${log_dir}/try-${try}-lane-${lane}.log" 2>&1 &
    pids+=("$!")
  done
  for index in "${!pids[@]}"; do
    if ! wait "${pids[$index]}"; then
      failed=1
      printf '[load-smoke] try %s lane %s failed:\n' "$try" "$((index + 1))"
      sed 's/^/    /' "${log_dir}/try-${try}-lane-$((index + 1)).log"
    fi
  done
  stop_server
  return "$failed"
}

start_stress
passed=0
for try in $(seq "$tries"); do
  if run_try "$try"; then
    passed=$((passed + 1))
    printf '[load-smoke] try %s/%s passed\n' "$try" "$tries"
  else
    printf '[load-smoke] try %s/%s FAILED\n' "$try" "$tries"
  fi
done

printf '[load-smoke] %s of %s tries passed (concurrency %s, stress %s, warm %s)\n' "$passed" "$tries" "$concurrency" "$stress" "$warm"
[[ "$passed" -eq "$tries" ]]

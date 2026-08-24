#!/usr/bin/env bash
# chain-runner.sh — usage: chain-runner.sh <chain-dir>
set -u
chain="${1:?usage: chain-runner.sh <chain-dir>}"
state="$chain/.state"; mkdir -p "$state"
MAX_RETRIES=2 BASE_DELAY=5 MAX_PASSES=10

st() { cat "$state/$1" 2>/dev/null || echo pending; }
ok_deps() {
  [ -f "$chain/steps/$1/needs" ] || return 0
  local d
  while read -r d; do
    [ -z "$d" ] && continue
    [ "$(st "$d")" = "done" ] || return 1
  done < "$chain/steps/$1/needs"
}

for pass in $(seq 1 "$MAX_PASSES"); do
  progressed=0
  for step_dir in "$chain"/steps/*/; do
    id=$(basename "$step_dir")
    case "$(st "$id")" in done|failed|blocked) continue ;; esac
    ok_deps "$id" || continue
    progressed=1; echo in_progress > "$state/$id"; echo "[run] $id: in_progress"
    mr="$MAX_RETRIES"; [ -f "$step_dir/retries" ] && mr="$(cat "$step_dir/retries")"
    attempt=0
    while :; do
      rc=0
      bash "$step_dir/cmd.sh" >"$state/$id.log" 2>&1 || rc=$?
      if [ "$rc" -eq 0 ] && [ -f "$step_dir/verify.sh" ]; then
        bash "$step_dir/verify.sh" >>"$state/$id.log" 2>&1 || rc=$?
      fi
      if [ "$rc" -eq 0 ]; then echo done > "$state/$id"; echo "[run] $id: done"; break; fi
      attempt=$((attempt + 1))
      if [ "$attempt" -gt "$mr" ]; then
        echo failed > "$state/$id"
        echo "[run] $id: FAILED after $attempt attempts — see $state/$id.log"
        break
      fi
      sleep $((BASE_DELAY * (attempt * attempt)))
    done
  done
  [ "$progressed" -eq 1 ] || break
done

undone=0
while IFS= read -r f; do
  [ "$(cat "$f")" = "done" ] || undone=$((undone + 1))
done < <(find "$state" -type f ! -name '*.log')
[ "$undone" -eq 0 ] || echo "[run] NOTE: $undone step(s) not done — inspect .state/"

echo "--- summary ---"
while IFS= read -r f; do
  printf '%-28s %s\n' "${f##*/}" "$(cat "$f")"
done < <(find "$state" -type f ! -name '*.log' | sort)

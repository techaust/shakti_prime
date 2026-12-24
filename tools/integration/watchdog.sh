#!/usr/bin/env bash
# watchdog.sh: every 5 minutes, one line per slice worktree idle for 20 minutes (no commit, no
# file change, no running node process and no shell waiting for the heavy-command lock). Run it
# under a monitor. Slugs listed one per line in $WT_ROOT/.done are skipped.
#
# One watchdog per worktree folder: it writes its process id and start time to
# $WT_ROOT/.watchdog.pid, and a new one first stops the one named there. A process id outlives its
# process and is given to another one later, another folder's watchdog among them, so the process is
# stopped only when it started at the saved time and its command line is `bash .../watchdog.sh`.
. "$(dirname "$0")/lib.sh"
ROOT="$(wt_root)"
PIDFILE="$ROOT/.watchdog.pid"
# How long a new watchdog waits for the earlier one to end: the time one look over the worktrees
# may still take, since bash acts on the signal once the command in hand has finished.
STOP_WAIT_SECONDS=30

# start_of <pid>: when the process started, in clock ticks since the machine did: field 22 of its
# stat line. The name in field 2 may hold spaces and brackets, so the count begins after its last ).
start_of() {
  local line fields
  read -r line 2>/dev/null <"/proc/$1/stat" || return 1
  read -ra fields <<<"${line##*) }"
  echo "${fields[19]}"
}

# is_watchdog <pid> <start time>: the process runs, it is the one that started then, and it is bash
# running a script named watchdog.sh. An editor or a grep that names the file is not, nor is a shell
# given it inside a `-c` command. Read from /proc, which Linux and Git Bash both have; where it
# cannot be read, or no start time was saved, the answer is no.
is_watchdog() {
  local args=() shell
  [ -n "$2" ] && [ "$(start_of "$1")" = "$2" ] || return 1
  mapfile -d '' -t args 2>/dev/null <"/proc/$1/cmdline"
  shell="${args[0]:-}"
  shell="${shell##*[\\/]}"
  [ "${shell%.exe}" = bash ] && [[ "${args[1]:-}" =~ (^|[\\/])watchdog\.sh$ ]]
}

stop_earlier_watchdog() {
  local old started waited=0
  read -r old started 2>/dev/null <"$PIDFILE"
  [[ $old =~ ^[0-9]+$ ]] && [ "$old" != "$$" ] || return 0
  if ! is_watchdog "$old" "$started"; then
    kill -0 "$old" 2>/dev/null &&
      echo "watchdog: process $old, saved by an earlier watchdog, is another process now; it is left alone"
    return 0
  fi
  kill "$old" 2>/dev/null
  while is_watchdog "$old" "$started" && [ "$waited" -lt "$STOP_WAIT_SECONDS" ]; do
    sleep 1
    waited=$((waited + 1))
  done
  if is_watchdog "$old" "$started"; then
    echo "watchdog: asked the earlier watchdog (process $old) to stop; it ends after the look it is making"
  else
    echo "watchdog: stopped the earlier watchdog (process $old)"
  fi
}

ME="$$ $(start_of "$$")"

# At the end: the pause's own `sleep` is stopped, so nothing keeps the monitor's output open, and
# the saved id is removed unless a newer watchdog has already written its own there.
PAUSE=
finish() {
  [ -n "$PAUSE" ] && kill "$PAUSE" 2>/dev/null
  [ "$(cat "$PIDFILE" 2>/dev/null)" = "$ME" ] && rm -f "$PIDFILE"
}

node_procs() {
  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='node.exe' or name='bash.exe'\" | ForEach-Object { \$_.CommandLine }" 2>/dev/null
  else
    ps -eo args 2>/dev/null | grep -E '(^|/)node |heavy\.sh'
  fi
}

stop_earlier_watchdog
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
echo "$ME" >"$PIDFILE"

while true; do
  now=$(date +%s)
  procs=$(node_procs)
  for wt in "$ROOT"/*/; do
    slug=$(basename "$wt")
    grep -qx "$slug" "$ROOT/.done" 2>/dev/null && continue
    [ -e "$wt/.git" ] || continue
    last_commit=$(git -C "$wt" log -1 --format=%ct 2>/dev/null || echo 0)
    last_file=$(find "$wt" -path "$wt/node_modules" -prune -o -path "*/.turbo" -prune -o -type f -newermt "-20 minutes" -print -quit 2>/dev/null)
    running=$(printf '%s\n' "$procs" | grep -c "$(basename "$ROOT")[\\/]$slug")
    if [ $((now - last_commit)) -gt 1200 ] && [ -z "$last_file" ] && [ "$running" -eq 0 ]; then
      echo "IDLE $slug: no commit for $(((now - last_commit) / 60)) min, no file change in 20 min, no running process"
    fi
  done
  # In the background, so a signal ends the pause at once.
  sleep 300 &
  PAUSE=$!
  wait "$PAUSE"
  PAUSE=
done

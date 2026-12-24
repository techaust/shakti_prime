#!/usr/bin/env bash
# watchdog-test.sh [path to watchdog.sh]: checks that a new watchdog stops the earlier one of the
# same worktree folder and nothing else. It runs on a worktree folder of its own in a temporary
# folder (WT_ROOT), so it neither reads nor stops the watchdog of a real one, and every process it
# starts it ends itself.
set -u
WATCHDOG="$(cd "$(dirname "${1:-$0}")" && pwd)/watchdog.sh"
WORK=$(mktemp -d)
export WT_ROOT="$WORK/wt"
PIDFILE="$WT_ROOT/.watchdog.pid"
mkdir -p "$WT_ROOT"
started=()
cleanup() {
  local pid
  for pid in "${started[@]}"; do kill "$pid" 2>/dev/null; done
  wait 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup EXIT
fail=0
check() { # check <description> <command...>
  local what=$1
  shift
  if "$@"; then echo "ok   $what"; else echo "FAIL $what"; fail=1; fi
}
alive() { kill -0 "$1" 2>/dev/null; }
gone() { ! alive "$1"; }
# start_of <pid>: field 22 of its stat line, counted here from the end of the line's name.
start_of() { sed 's/.*) //' "/proc/$1/stat" | cut -d' ' -f20; }
saved() { [ "$(cat "$PIDFILE" 2>/dev/null)" = "$1 $(start_of "$1" 2>/dev/null)" ]; }
# start <log>: a watchdog in the background, waited for until it has saved its id; its id in $dog.
start() {
  bash "$WATCHDOG" >"$1" 2>&1 &
  dog=$!
  started+=("$dog")
  for _ in $(seq 1 100); do saved "$dog" && return 0; sleep 0.1; done
}

start "$WORK/first.log"
first=$dog
check 'the first watchdog runs and saves its id' saved "$first"
check 'the first watchdog runs' alive "$first"
check 'the first watchdog says nothing of an earlier one' test ! -s "$WORK/first.log"
for _ in $(seq 1 100); do pause=$(pgrep -P "$first" sleep) && break; sleep 0.1; done
check 'the first watchdog is in its pause' test -n "$pause"

start "$WORK/second.log"
second=$dog
check 'the second watchdog stops the first' gone "$first"
check "the first one's pause ends with it" gone "$pause"
check 'the second watchdog runs' alive "$second"
check 'the second watchdog has saved its id' saved "$second"
check 'the second watchdog says which one it stopped' \
  grep -qx "watchdog: stopped the earlier watchdog (process $first)" "$WORK/second.log"

kill "$second"
wait "$second" 2>/dev/null
check 'a stopped watchdog removes its saved id' test ! -e "$PIDFILE"

# A saved id that now belongs to another process whose command line is a watchdog's: the watchdog of
# another folder, and an unrelated script of the same name. Each is left running, the id saved with
# another start time or with none.
mkdir -p "$WORK/elsewhere" "$WORK/script"
WT_ROOT="$WORK/elsewhere" bash "$WATCHDOG" >"$WORK/elsewhere.log" 2>&1 &
elsewhere=$!
started+=("$elsewhere")
printf 'sleep 300\n:\n' >"$WORK/script/watchdog.sh"
bash "$WORK/script/watchdog.sh" &
namesake=$!
started+=("$namesake")
for _ in $(seq 1 100); do [ -s "$WORK/elsewhere/.watchdog.pid" ] && break; sleep 0.1; done
for pid in "$elsewhere" "$namesake"; do
  for since in " $(($(start_of "$pid") - 1))" ''; do
    echo "$pid$since" >"$PIDFILE"
    start "$WORK/reused.log"
    check "a watchdog.sh that did not start at the saved time ('$since') is left running" alive "$pid"
    check 'and the watchdog says so' grep -q "process $pid, .* is left alone" "$WORK/reused.log"
    check 'and the watchdog runs' alive "$dog"
    kill "$dog"
    wait "$dog" 2>/dev/null
  done
done
kill "$elsewhere"
wait "$elsewhere" 2>/dev/null

# A saved id that now belongs to another program: each of these is left running.
sleep 300 &
other=$!
started+=("$other")
# A shell whose command only ends in the script's name, and an unrelated script that is given it.
bash -c 'sleep 300; : tools/integration/watchdog.sh' &
shell=$!
started+=("$shell")
printf 'sleep 300\n:\n' >"$WORK/reader.sh"
bash "$WORK/reader.sh" tools/integration/watchdog.sh &
reader=$!
started+=("$reader")
for pid in "$other" "$shell" "$reader"; do
  echo "$pid $(start_of "$pid")" >"$PIDFILE"
  start "$WORK/other.log"
  check "another program's process is left running ($(tr '\0' ' ' <"/proc/$pid/cmdline" | cut -c1-40))" alive "$pid"
  check 'and the watchdog says so' grep -q "process $pid, .* is left alone" "$WORK/other.log"
  check 'and the watchdog runs' alive "$dog"
  kill "$dog"
  wait "$dog" 2>/dev/null
done

# A saved id no process has, and a file that holds no id.
sleep 0 &
dead=$!
wait "$dead"
for text in "$dead" "$dead 12345" '' 'not a number' '-1'; do
  printf '%s\n' "$text" >"$PIDFILE"
  start "$WORK/dead.log"
  check "a saved id of '$text' is passed over" saved "$dog"
  check 'and nothing is said of it' test ! -s "$WORK/dead.log"
  kill "$dog"
  wait "$dog" 2>/dev/null
done

for pid in "$shell" "$reader" "$namesake"; do pkill -P "$pid" sleep; done
if ((fail)); then
  echo 'watchdog-test: failed'
  exit 1
fi
echo 'watchdog-test: every check passed'

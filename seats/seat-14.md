seat: 14
max_agents: 2
updated: 23-12-2026 18:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 714
role: review
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: review: fu-lockfile-judged done
note: Tier A, the first of two; do not read the other's. Try to get past it: a lockfile that makes the real pnpm 12.10.1 fetch or run something else than main's (another registry, a file, a link, an alias, a patched package, a script, an engine), and yet waits for no label; by the look before the merge and by the look after the label; files over 1 MiB, moved, renamed, twice in one document, odd bytes. Your own trials in a network namespace with loopback only, as the builder's. Light on the machine: beside your prep.

lane: 737
role: brief
branch: fix/fu-joined-retention
run_file: docs/runs/phase7/fu-joined-retention.md
wait_for: none
done_when: brief: fu-joined-retention drafted
note: Draft the outline into a brief. The owner's decision at its top stands. Read the code each point names and say what is true today, with file and line; the smallest right build; each choice marked (lead to confirm) with your recommendation; the reads and their cost; the tests that fail today; the files owned and what must not be touched; the review checklist whole. No code. Read fix/fu-joined-customers and fix/fu-erase-own (seat 1 builds it) first.

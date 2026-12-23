seat: 14
max_agents: 2
updated: 23-12-2026 18:16 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 642
role: prep
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: report: fu-inbox-knowledge fixes
done_when: report: fu-inbox-knowledge prepped
note: 21:00: the line is origin/fix/fu-money-confirm (it holds main with fu-papers, then imports, messaging, leave and money; migrations to 0436); origin/main has #458 besides. Take both in by merge commits. Two short slices go before you with 0437 and 0438 (fu-rehearsal-flake, fu-scope-null), so number after 0438; the lead moves the number again if needed. Seat 15's fixes are done, all ten: read its list of pictures. Then the full prep: integrate.sh in parts, every journey, one project and part at a time, the pictures opened by you. Say in the report what an approver sees that is new.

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

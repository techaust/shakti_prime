seat: 10
max_agents: 2
updated: 23-12-2026 18:27 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 731
role: fix
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: review: fu-lockfile-judged done
done_when: report: fu-lockfile-judged fixes
note: Two Tier A reviews: seat 14's in the Review section, seat 3's on origin/review/fu-lockfile-judged-2 (copy it in word for word). Every finding of both, each with its look seen to fail; the owner reads and labels this once, so leave nothing for a second round. The lead's answers to seat 3's: 1 and 2 as the review proposes, 2 only so far as an unreadable lockfile that a clean merge of main left byte for byte as main has it keeps the label; 3, a limit of their own in the file, as handover.test.ts does; 4 to 8 as proposed; 9 is a follow-up, unless the look has just read the file and it is one line. CHECKS_PATH, PACKAGE_KEYS and EVAL_PATHS stay main's.  23:20: your prep of fu-group-writes is finished by the lead, who took the pictures from GitHub's own run: stop it, push nothing more on that branch.

lane: 741
role: build
branch: fix/fu-visit-cancelled
run_file: docs/runs/phase7/fu-visit-cancelled.md
wait_for: none
done_when: report: fu-visit-cancelled early check
note: A brief to build from: thank you, build it. The lead's answers stand at the end. Tier B with the care of an A, since it writes to customers. Start from origin/fix/fu-visits-end as it is now (its fixes run on seat 16; take it in again when it reports) with origin/fix/fu-phone-signout, the line (migrations to 0446), taken in; number after 0450 for now. To the early check: the milestone, the event's two fields, the definers, the send worker's refusal, the notice, with their tests by the table of races; no screen. The lockfile guard's fixes (731) come first when seat 14's review is in.

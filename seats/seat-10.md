seat: 10
max_agents: 2
updated: 23-12-2026 18:16 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 731
role: fix
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: review: fu-lockfile-judged done
done_when: report: fu-lockfile-judged fixes
note: Two Tier A reviews: seat 14's in the Review section, seat 3's on origin/review/fu-lockfile-judged-2 (copy it in word for word). Every finding of both, each with its look seen to fail; the owner reads and labels this once, so leave nothing for a second round. The lead's answers to seat 3's: 1 and 2 as the review proposes, 2 only so far as an unreadable lockfile that a clean merge of main left byte for byte as main has it keeps the label; 3, a limit of their own in the file, as handover.test.ts does; 4 to 8 as proposed; 9 is a follow-up, unless the look has just read the file and it is one line. CHECKS_PATH, PACKAGE_KEYS and EVAL_PATHS stay main's.  23:20: your prep of fu-group-writes is finished by the lead, who took the pictures from GitHub's own run: stop it, push nothing more on that branch.

lane: 736
role: brief
branch: fix/fu-visit-cancelled
run_file: docs/runs/phase7/fu-visit-cancelled.md
wait_for: none
done_when: brief: fu-visit-cancelled drafted
note: Draft the outline into a brief. The owner's decision at its top stands. Read the code each point names and say what is true today, with file and line; the smallest right build; each choice marked (lead to confirm) with your recommendation; the reads and their cost; the tests that fail today; the files owned and what must not be touched; the review checklist whole. No code. Read fix/fu-visits-end's run file and code: it is what this one stands on.

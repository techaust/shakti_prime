seat: 5
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 514
role: fix
branch: fix/fu-merge-guard
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: report: fu-merge-guard fixes
note: Both reviews are in: seat 10's in this file, seat 12's in the same file on review/fu-merge-guard-2 (copy it into the Review section first). Fix all of seat 10's 1, 2 and 4 to 9, and of seat 12's 1 to 6 and 8 to 10. Seat 10's 3, by the lead's word while the owner is asked: the minute before the label becomes 15 minutes, as a named number with its reason, and the run's summary tells the owner when to add the label again. Seat 12's 7: a red Dependabot pull request is not updated, so Dependabot keeps its own upkeep. SECURITY says what the label guards against and what it does not (seat 10's 4). Each fix with a case whose stand-in parses addresses as a real client does; run seat 10's attacks and random search again on the result.

lane: 544
role: brief
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: none
done_when: brief: vs-stock drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-stock drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

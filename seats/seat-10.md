seat: 10
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 515
role: fix
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: report: fu-finance-speed fixes
note: Both reviews are in: seat 3's in this file, seat 17's in the same file on review/fu-finance-speed-2 (copy it into the Review section first). Fix seat 3's 1 to 3 and seat 17's 2 to 4 (its 4 and seat 3's 2 are one test). Seat 17's 1, the Executive's job-cost summary at 311 to 324 ms: look once more at its plan for something that changes no row and loosens no rule (what it reads twice, a missing index, a join in the wrong order); if it comes under 300 ms on a fresh database in runs of 100, record it, and if not, finance.md says plainly that it misses, by how much and why. No cache.

lane: 546
role: brief
branch: feat/vs-money
run_file: docs/runs/phase7/vs-money.md
wait_for: none
done_when: brief: vs-money drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-money drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

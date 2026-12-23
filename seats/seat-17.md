seat: 17
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 518
role: review
branch: review/fu-test-suites-2
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: review: fu-test-suites done
note: Tier A, the second of two independent reviews, on a review branch. Your part is the tests: break each rule once and see its case fail; no case dropped, the counts before and after; the control of each definer really reaching its answer; India's day on both sides of 18:30 UTC; the stock fixture leaving nothing; points 5 and 6 without a longer wait hiding a fault.

lane: 549
role: brief
branch: feat/vs-public
run_file: docs/runs/phase7/vs-public.md
wait_for: none
done_when: brief: vs-public drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-public drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

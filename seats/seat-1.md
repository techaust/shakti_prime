seat: 1
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 517
role: review
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: review: fu-test-suites done
note: Tier A, the first of two independent reviews (seat 17 makes the other on its own branch; do not read it). Your part is the leak: the five Tally definers and their commands under ADR 0016's rule, from main's latest bodies; the plain refusal; an Executive of one company, of all four, and one narrowed by the switcher; the list of other writers of shared rows and whether each really checks; and whether anything a connector itself does is now refused.

lane: 542
role: brief
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: brief: vs-leads drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-leads drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

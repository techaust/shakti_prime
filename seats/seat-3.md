seat: 3
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 519
role: review
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: review: fu-ci-journeys done
note: Two independent reviews, yours the first (seat 12 makes the other on its own branch). Your part is that nothing is checked less: every spec once per pull request and none twice; the gathering job named Security suite (real Postgres) failing for a part that failed, was skipped, cancelled or timed out; the ruleset's six names; automerge.yml reading the whole run; the masks of point 5 hiding no more than before; the two flakes fixed at their cause and by no wait or retry.

lane: 540
role: brief
branch: feat/vs-shell
run_file: docs/runs/phase7/vs-shell.md
wait_for: none
done_when: brief: vs-shell drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-shell drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

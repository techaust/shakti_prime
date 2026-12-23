seat: 6
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 523
role: review
branch: review/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: review: fu-page-weight done
note: Tier B, one review, on a review branch while seat 4 preps the slice. Your time on what a person could notice: a menu whose code cannot be fetched, keyboard and screen reader on the parts that load late, a first frame that jumps, the compiled messages against the parsed ones with odd values, a class the short table does not know, the theme before paint; and that no limit rose.

lane: 551
role: brief
branch: feat/vs-field
run_file: docs/runs/phase7/vs-field.md
wait_for: none
done_when: brief: vs-field drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-field drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

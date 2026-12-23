seat: 13
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 535
role: build
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: report: fu-settings-safety done
note: continue. The early check is accepted, its assumptions too. Go on to points 3 to 10 with their journeys. One addition to point 5: fu-test-suites now refuses register, rotate, retire key, revoke and publish unless the person acts for all the companies (ADR 0016); the Tally connector screen offers them only then, and otherwise says in a sentence to choose All companies, or who can. The two races you met in handover.spec.ts: find the cause of the lost menu and of the missing notice, and fix them in the screen or the journey if each is a few lines, else report them.

lane: 548
role: brief
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: brief: vs-settings drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-settings drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

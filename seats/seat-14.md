seat: 14
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 528
role: review
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: review: fu-hr-leave done
note: Tier B, one review. Your time on: the definer and the guard from main's latest; the same leave delivered twice, late, after a change; IST days; the workers' principal holding nothing of a person's; asking for somebody with no sign-in, by role and company; the schedule's clashes.

lane: 547
role: brief
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: none
done_when: brief: vs-insight drafted
note: A brief for the visual build, not a build: change only the run file, and commit brief: vs-insight drafted. Read docs/runs/phase7/visual-build.md first (on docs/design-approved until it is on main), then the drawing's pages and reports your outline names, the audit, and the screens' code as the fix slices leave it (their branches fix/fu-*). In place of the phase design named in your prompt, write the brief in the form of docs/runs/phase7/vs-kit.md on feat/vs-kit: the numbered points, screen by screen, each saying what changes for the person and which part of the kit it uses; every query that is missing with its cost; every new function of the drawing marked as such; what the drawing shows that the product cannot do, and what to do instead; the journeys and pictures; Files owned and Do not touch, so that no two area slices meet; the early check; the review checklist. A slice that would take longer than about a day of building is split in two, and you say where. Mark each choice of your own (lead to confirm).

seat: 19
max_agents: 2
updated: 23-12-2026 13:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 628
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave on the queue
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. Short, and before your review lane. Very good prep. The queue before this slice is fu-projects-truth, fu-files-guides and fu-page-weight (pull requests 451 to 453): merge origin/fix/fu-page-weight, which holds main and all three, and renumber after 0421. By hand: away-panel.tsx (fu-projects-truth asks before Remove; an approved leave offers none; the new question reads its days with lastMinuteAway()), docs/05-database.md and schedule.test.ts: both sides' cases stay. app.schedule_slots_guard() and the guards of unavailability against the queue's latest text. The new limits are lower: none is raised; a dialog too heavy loads late. The picture schedule-time-away must not depend on hr.spec.ts: the journey makes or hides its own rows, as slice-integration section 10 says; remake it in each project after the whole project's run. Then typecheck, web and domain unit tests, the whole security suite on a fresh database, build, js-budget, and the journeys hr, schedule, projects, visits in three projects. Link the run file from the design's line on leave (docs/03-roadmap-appendix/phase5.md, section 6.4).

lane: 631
role: review
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: report: fu-joined-customers fixes
done_when: review: fu-joined-customers check
note: The check of the fixes of both reviews, by data: your own cases (a) and (b) of finding 1 and the pair of finding 2 first, then chains, a family's shared phone, a customer kept for tax, and what the person's own copy holds. Short. Verdict: may it be prepared for the merge.

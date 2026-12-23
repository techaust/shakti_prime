seat: 19
max_agents: 2
updated: 23-12-2026 10:59 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 628
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave on the queue
note: Short, and before your review lane. Very good prep. The queue before this slice is fu-projects-truth, fu-files-guides and fu-page-weight (pull requests 451 to 453): merge origin/fix/fu-page-weight, which holds main and all three, and renumber after 0421. By hand: away-panel.tsx (fu-projects-truth asks before Remove; an approved leave offers none; the new question reads its days with lastMinuteAway()), docs/05-database.md and schedule.test.ts: both sides' cases stay. app.schedule_slots_guard() and the guards of unavailability against the queue's latest text. The new limits are lower: none is raised; a dialog too heavy loads late. The picture schedule-time-away must not depend on hr.spec.ts: the journey makes or hides its own rows, as slice-integration section 10 says; remake it in each project after the whole project's run. Then typecheck, web and domain unit tests, the whole security suite on a fresh database, build, js-budget, and the journeys hr, schedule, projects, visits in three projects. Link the run file from the design's line on leave (docs/03-roadmap-appendix/phase5.md, section 6.4).

lane: 615
role: review
branch: review/fu-joined-customers-2
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: review: fu-joined-customers done
note: Tier A, the second of two; do not read the other's. Yours is the erasure and what a person is told: a customer erased with joined ones, through several joins, and who may start it; what stays for tax and why; every table and json column where a name, number or GSTIN of a joined customer can remain; the undo after an erasure; the question's words and numbers for each role; the definers' rights, search_path and grants against main's latest texts. Lane 567 comes first when both want the machine.

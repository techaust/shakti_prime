seat: 19
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 628
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave on the queue
note: NEWS 17:30: the queue is one pull request, 454: origin/fix/fu-ci-journeys holds it all (projects, files, lighter pages and the journeys in two parts). Take that branch in before your journeys, also if you had taken fix/fu-page-weight; pictures of a dialog are made with its snap.ts, one project and one part at a time. Short, and before your review lane. Very good prep. The queue before this slice is fu-projects-truth, fu-files-guides and fu-page-weight (pull requests 451 to 453): merge origin/fix/fu-page-weight, which holds main and all three, and renumber after 0421. By hand: away-panel.tsx (fu-projects-truth asks before Remove; an approved leave offers none; the new question reads its days with lastMinuteAway()), docs/05-database.md and schedule.test.ts: both sides' cases stay. app.schedule_slots_guard() and the guards of unavailability against the queue's latest text. The new limits are lower: none is raised; a dialog too heavy loads late. The picture schedule-time-away must not depend on hr.spec.ts: the journey makes or hides its own rows, as slice-integration section 10 says; remake it in each project after the whole project's run. Then typecheck, web and domain unit tests, the whole security suite on a fresh database, build, js-budget, and the journeys hr, schedule, projects, visits in three projects. Link the run file from the design's line on leave (docs/03-roadmap-appendix/phase5.md, section 6.4).

lane: 631
role: review
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: report: fu-joined-customers fixes
done_when: review: fu-joined-customers check
note: The check of the fixes of both reviews, by data: your own cases (a) and (b) of finding 1 and the pair of finding 2 first, then chains, a family's shared phone, a customer kept for tax, and what the person's own copy holds. Short. Verdict: may it be prepared for the merge.

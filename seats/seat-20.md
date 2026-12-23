seat: 20
max_agents: 2
updated: 23-12-2026 15:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 686
role: prep
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites on the queue
note: Short. Very good prep, and right to name the sweep. Take the line in: origin/fix/fu-money-confirm holds main (pull requests to 463), imports, messaging, leave and money, migrations to 0436; yours is numbered after it. By hand: docs/05-database.md and phase4-sweep.test.ts. The stricter sweeps meet every definer the line brought (the papers' five, a vendors' undo, the voice notes' four, a leave's time away, the retired files' two, the visits' and the receipts'): each gets a control that is answered, or a reviewed reason in your list, and each is seen to fail with app.has_perm() always true. Then typecheck, the unit tests of db and domain, the whole security suite once on a fresh database, lint of the folders you touch. No journey: no screen changes. fu-group-writes stands right behind you and takes you in. One push.

lane: 696
role: review
branch: review/fu-teams-1
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: review: fu-teams done
note: Tier A, the first of two; do not read the other's. The rights, by data, on a fresh database: who may make, rename and archive a team, put a person in one, take them out; from one company and from all; a person of several companies; a team of another company named by its id; two Executives at once; the last leader taken out; a caller who joins with old leads (the team lead then sees them), one who leaves with open leads, Move all leads before and after; what each role reads before and after a change, over leads, customers, calls, quotes, targets, the Inbox; an invitation never answered; the audit trail; a session open during the change. What the owner decided stands in docs/11-decisions.md on origin/docs/status-23-12 and in the lead's answers here. The builder still runs the whole suite and the journeys on a fresh database: not your task.

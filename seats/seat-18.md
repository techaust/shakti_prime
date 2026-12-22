seat: 18
max_agents: 2
updated: 22-12-2026 21:28 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 488
role: build
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs done
note: continue. The early check is accepted. Go on to points 2, 4, 5, 6 and 8. Point 7 is unblocked and yours, server side too: phase 4's design (docs/03-roadmap-appendix/phase4.md, the check-in command) says a check-in with no place is recorded for review and never refused. So geo becomes optional in the contract, the three columns nullable by a migration with a check that they are all there or all absent, the command records no distance, not within the geofence, and needs_review, and Team attendance says No place was sent where it shows the distance today (one line of components/hr/team-attendance-screen.tsx, which no other slice owns). An older app that sends a place works as before. Tests: with and without a place, for an office and for a visit, the wrong company, and the audit row still without a position. Run test:security in full. Two checks on the drafts: they leave the phone whenever its records are wiped (sign-out for another person, a phone signed out by the office), and an unsaved draft is named before a sign-out that would lose it, by F2's rule for unsent work. F4: do not touch _layout.tsx; if the phone's own Back cannot be right without it, say so and it waits for SR1.

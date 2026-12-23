seat: 20
max_agents: 2
updated: 23-12-2026 23:05 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 716
role: build
branch: fix/fu-aged-suites
run_file: docs/runs/phase7/fu-aged-suites.md
wait_for: none
done_when: report: fu-aged-suites done
note: What it waited for is there: start from origin/fix/fu-test-suites (pull request 468: main with everything up to voice, and the clean-up you know; migrations to 0441). Points 1 to 10, point 10 too, since fu-projects-truth and fu-hr-leave are on main. Each test shown to pass twice on one database that has run the suites and the journeys' seed before, and to fail when the rule it checks is broken. Your review of the public pages (708) comes first when that report is in.

lane: 807
role: fix
branch: fix/fu-leave-cancel
run_file: docs/runs/phase7/fu-leave-cancel.md
wait_for: none
done_when: report: fu-leave-cancel fixes
note: Two reviews: seat 7's seven in the run file, seat 15's ten on origin/review/fu-leave-cancel-2 (take that branch in). All of them, each with a test seen to fail on the old code. The lead's answers. First review: 1, the event is raised whenever a visit comes to stand on a day it did not stand on before, for whoever is on it. 2 (and the second's 2), the days that stay are counted afresh by today's calendar and shift, everything else of the leave goes back; the dialog, the balance, the board, attendance and the sheet say the same number, and the design's point says so. 3, whoever books visits is told leave from today on alone, never leave gone by. 4, judged over every company the person has a role in, as main did. 5, as proposed. 6, the reason is kept out of the audit row, which says that one was given; it stands on the request; the helper says who reads it. 7 (and the second's 4), the person's own list shows until when it was and the reason, and the person gets the notice an approval gives, if approvals give one. Second review: 1, the dialog names the days cancelled, today among them, and says that a day gone by with no check-in becomes Absent, on the salary sheet too; it opens on the days still to come for leave under way. 3, joining a crew while on approved leave names the clash and asks for a reason, as main did, whoever the person is: judged at the save, without waiting for the event. 5 to 10 as proposed. Take in origin/main (#475); migrations after 0454. What cannot be run in ten minutes the lead runs on GitHub: say so. If you need a fresh database and cannot make one, say it once in the report.

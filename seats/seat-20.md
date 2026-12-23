seat: 20
max_agents: 2
updated: 23-12-2026 23:32 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 807
role: fix
branch: fix/fu-leave-cancel
run_file: docs/runs/phase7/fu-leave-cancel.md
wait_for: none
done_when: report: fu-leave-cancel fixes
note: Two reviews: seat 7's seven in the run file, seat 15's ten on origin/review/fu-leave-cancel-2 (take that branch in). All of them, each with a test seen to fail on the old code. The lead's answers. First review: 1, the event is raised whenever a visit comes to stand on a day it did not stand on before, for whoever is on it. 2 (and the second's 2), the days that stay are counted afresh by today's calendar and shift, everything else of the leave goes back; the dialog, the balance, the board, attendance and the sheet say the same number, and the design's point says so. 3, whoever books visits is told leave from today on alone, never leave gone by. 4, judged over every company the person has a role in, as main did. 5, as proposed. 6, the reason is kept out of the audit row, which says that one was given; it stands on the request; the helper says who reads it. 7 (and the second's 4), the person's own list shows until when it was and the reason, and the person gets the notice an approval gives, if approvals give one. Second review: 1, the dialog names the days cancelled, today among them, and says that a day gone by with no check-in becomes Absent, on the salary sheet too; it opens on the days still to come for leave under way. 3, joining a crew while on approved leave names the clash and asks for a reason, as main did, whoever the person is: judged at the save, without waiting for the event. 5 to 10 as proposed. Take in origin/main (#475); migrations after 0454. What cannot be run in ten minutes the lead runs on GitHub: say so. If you need a fresh database and cannot make one, say it once in the report.

lane: 815
role: build
branch: feat/vs-people
run_file: docs/runs/phase7/vs-people.md
wait_for: none
done_when: report: vs-people early check
note: Moved here on 24-12-2026: the seat that had it has stopped. Labels and emails are with their reviewer: thank you. Next, people and My work, the second part of the money area: the early check only, its reads with their tests by role and company and their plans at volume; no screen, those wait for vs-shell. The brief is docs/runs/phase7/vs-people.md on feat/vs-money: take that branch in (its reads of the money part are done and approved) with origin/main (pull request 472). Every mark is answered by visual-borders.md section 2, the rows money and people (on main): it holds where the brief says otherwise. fix/fu-leave-cancel (seat 19) changes leave: keep its rule of who sees which leave dates, and take it in when it reports. Number a migration after 0451.

seat: 17
max_agents: 2
updated: 24-12-2026 21:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1065
role: review
branch: feat/vs-home
run_file: docs/runs/phase7/vs-home.md
wait_for: report: vs-home ready
done_when: review: vs-home last look
note: N1 to N4 and H1 of seat 20's check by the ways they were found, the 20 pairs of roles first, and nothing else; then it merges. You wrote the first review of Home.

lane: 972
role: review
branch: fix/fu-person-leaves
run_file: docs/runs/phase7/fu-person-leaves.md
wait_for: report: fu-person-leaves done
done_when: review: fu-person-leaves check
note: Opens when it is reported done. DR1 to DR16 by the ways you found them, the way back, the night at close with Executives among those who left; then the screens as HR, an Executive of one company and of all, and the person who left, on a computer and a phone. A review that will have saved the group a bad morning.

lane: 1002
role: fix
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: report: vs-sales fixes
note: Start now with the data's findings 2 to 7 (seat 20's); the screens' review is being written by seat 1 and joins the same round. The lead's word stands at the end of the reports.

seat: 19
max_agents: 2
updated: 25-12-2026 13:51 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1174
role: fix
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns joined
note: You know Stock's join best: the lead's word of 25-12-2026, 17:15, at the end of the report is the list.

lane: 1194
role: review
branch: fix/fu-sign-in-closes
run_file: docs/runs/phase7/fu-sign-in-closes.md
wait_for: none
done_when: review: fu-sign-in-closes done
note: Moved from seat 14, which stands still. It is in join/two already: look at it there. The night's run on real Postgres and the field app: who is out, who is not, an Executive, two companies, put back.

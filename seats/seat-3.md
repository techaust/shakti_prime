seat: 3
max_agents: 2
updated: 24-12-2026 18:24 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 906
role: review
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: report: fu-phone-empty done
done_when: review: fu-phone-empty done
note: Beside the small ones, opens when it is reported done. As somebody whose phone is lost, one who stole it, an engineer whose phone comes back after a week, an Executive told of it: what the phone still holds and shows at each moment, what the office is told and when, a notice twice or never, a phone of another company.

lane: 988
role: fix
branch: feat/vs-people
run_file: docs/runs/phase7/vs-people.md
wait_for: none
done_when: report: vs-people last mends
note: Start now, short: A to D of seat 19's check, A first. The lead's word stands at the end of the reports. The people settings wait for this branch.

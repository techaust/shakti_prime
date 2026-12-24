seat: 3
max_agents: 2
updated: 24-12-2026 19:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1043
role: review
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: none
done_when: review: vs-settings-work check
note: Start now; the reviews you follow stand in the run file with their scenarios, take each one again as it was found. Your fourteen findings by the ways you found them, two people on each of the five forms, the website's key once more, then what the fixes brought with them, and your scores. An excellent review.

lane: 906
role: review
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: report: fu-phone-empty done
done_when: review: fu-phone-empty done
note: Beside the small ones, opens when it is reported done. As somebody whose phone is lost, one who stole it, an engineer whose phone comes back after a week, an Executive told of it: what the phone still holds and shows at each moment, what the office is told and when, a notice twice or never, a phone of another company.

lane: 1050
role: fix
branch: feat/vs-people
run_file: docs/runs/phase7/vs-people.md
wait_for: none
done_when: report: vs-people money points
note: Your two slices are one branch now, on main (5dec6e61b, joined by the lead): pull first. What is left of the last mends counts as reported. Money's last points on top, as the lead's word at the end of the run file says; then the pull request opens.

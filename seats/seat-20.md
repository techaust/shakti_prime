seat: 20
max_agents: 2
updated: 23-12-2026 23:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 716
role: build
branch: fix/fu-aged-suites
run_file: docs/runs/phase7/fu-aged-suites.md
wait_for: none
done_when: report: fu-aged-suites done
note: What it waited for is there: start from origin/fix/fu-test-suites (pull request 468: main with everything up to voice, and the clean-up you know; migrations to 0441). Points 1 to 10, point 10 too, since fu-projects-truth and fu-hr-leave are on main. Each test shown to pass twice on one database that has run the suites and the journeys' seed before, and to fail when the rule it checks is broken. Your review of the public pages (708) comes first when that report is in.

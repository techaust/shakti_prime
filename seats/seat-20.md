seat: 20
max_agents: 2
updated: 23-12-2026 19:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 716
role: build
branch: fix/fu-aged-suites
run_file: docs/runs/phase7/fu-aged-suites.md
wait_for: none
done_when: report: fu-aged-suites done
note: What it waited for is there: start from origin/fix/fu-test-suites (pull request 468: main with everything up to voice, and the clean-up you know; migrations to 0441). Points 1 to 10, point 10 too, since fu-projects-truth and fu-hr-leave are on main. Each test shown to pass twice on one database that has run the suites and the journeys' seed before, and to fail when the rule it checks is broken. Your review of the public pages (708) comes first when that report is in.

lane: 744
role: review
branch: feat/vs-public
run_file: docs/runs/phase7/vs-public.md
wait_for: report: vs-public fixes
done_when: review: vs-public check
note: The check of the fixes, short: S1 with your own list of addresses, in the browser and in the function, and with what the builder's list does not hold; S2 by pressing; P1 to P9 seen once each. Then your score of each page again, by the ten points. Verdict: may it be prepared for the merge.

lane: 750
role: review
branch: fix/fu-teams
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: review: fu-teams check
note: Short, first in line: the check of the fixes of both reviews. Your four cases of finding 1 again and new ones of your own: open work about a lead is read by somebody after every change, also a sizing review of a lead in no team, an archived team, a lead given away twice, two changes at once; the two new triggers' cost on a save and on Move all leads with thousands of tasks; what the migration's correction of old rows does on a full database. Then the sentences by three sample people. The branch holds the merge line now (migrations 0447 to 0450). Verdict: may it go to the owner's label.

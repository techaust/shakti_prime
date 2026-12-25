seat: 20
max_agents: 2
updated: 25-12-2026 09:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1149
role: build
branch: fix/fu-next-person
run_file: docs/runs/phase7/fu-next-person.md
wait_for: none
done_when: report: fu-next-person, the mechanism
note: The lead has approved your table and answered the questions (the word of 25-12-2026 at the end of the report). Build cut 1's mechanism and its corrections of what is told today; the new kinds follow in a lane of their own.

lane: 1151
role: fix
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: none
done_when: report: vs-home-work ready
note: Your six homes after seat 2's review: the lead's ruling of 25-12-2026 at the end of the report is the list, H1 first, then take in origin/join/two.

lane: 1009
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: report: fu-early-press fixes
done_when: review: fu-early-press check
note: Your findings by the ways you found them, then ten minutes of your own on a slow line with one thumb.

lane: 1015
role: review
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: report: fu-files-certain done
done_when: review: fu-files-certain done
note: Can a paper still lie in the store with no row, or a row stand ready with no paper? Two runs beside each other in every order, a store that fails, answers late or lies, a sweep that reads half its rows. Above all: can the listing ever delete a paper somebody still needs?

lane: 1038
role: review
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: report: fu-told-whatsapp fixes
done_when: review: fu-told-whatsapp check
note: The four ways of M1, M2, the notices once each, and your sixty lives again, compared first.

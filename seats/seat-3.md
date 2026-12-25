seat: 3
max_agents: 2
updated: 25-12-2026 09:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1128
role: fix
branch: feat/vs-settings-systems
run_file: docs/runs/phase7/vs-settings-systems.md
wait_for: none
done_when: report: vs-settings-systems ready
note: New to you: seats 18 and 19 built it, seat 16 checked it twice. Read its check of 25-12-2026 whole, then the lead's ruling at the end of the report: A to K, then take in origin/join/two.

lane: 1152
role: review
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: report: fu-early-press fixes
done_when: review: fu-early-press check
note: Your findings by the ways you found them, then ten minutes of your own on a slow line with one thumb.

lane: 1143
role: review
branch: fix/fu-other-person
run_file: docs/runs/phase7/fu-other-person.md
wait_for: report: fu-other-person done
done_when: review: fu-other-person, the second look
note: Tier A, the second of two, without reading seat 13's first: what is written, read, counted, paid or shown in the wrong person's name, when two people share one computer; and does the person at the screen understand what happened and lose nothing.

lane: 1159
role: review
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: report: fu-booked-and-away done
done_when: review: fu-booked-and-away, the people
note: Tier A, the other: as the engineer, the Project Manager, HR, the General Manager and the Executive, story 5 of docs/runs/phase7/joined-walk.md, on a computer and a phone: does each understand at once what is so and what to do.

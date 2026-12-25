seat: 6
max_agents: 2
updated: 25-12-2026 03:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1101
role: fix
branch: feat/vs-people-hr
run_file: docs/runs/phase7/vs-people-hr.md
wait_for: none
done_when: report: vs-people-hr ready
note: Your own slice, first in line once a place is free: three small points after seat 16's check; the lead's word of 25-12-2026 is the list.

lane: 1087
role: fix
branch: fix/fu-chance-tests
run_file: docs/runs/phase7/fu-chance-tests.md
wait_for: none
done_when: report: fu-chance-tests done
note: Start now. Moved here from seat 5, whose account waits for its limit; go on from what is pushed. `record-place.test.ts` is mended already on feat/vs-settings-people (it failed three GitHub runs tonight): take that file as it stands there. The settings of people are built with a careful hand, thank you; their review opens. Now what costs the whole line most: tests that fail by chance. The review of the money area stays yours and opens when it is reported done.

lane: 1109
role: fix
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: none
done_when: report: fu-early-press fixes
note: The same lane under a new number: before you start its agent, the seat session itself makes this slot's database fresh (seats/readme.md, 'A fresh database'), then the lead's last word in the run file. Start now. Moved here from seat 4, whose account waits for its limit; go on from what is pushed. Start now. A small script holds early presses; two ways are left in which it does what the person no longer wants or saves what they did not type. The review and the lead's word stand at the end of the run file.

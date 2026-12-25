seat: 17
max_agents: 2
updated: 25-12-2026 06:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1100
role: review
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: none
done_when: review: vs-insight check
note: As soon as a place is free. Your twelve points by the ways you found them, and your scores.

lane: 1108
role: review
branch: fix/fu-seen-areas
run_file: docs/runs/phase7/fu-seen-areas.md
wait_for: report: fu-seen-areas done
done_when: review: fu-seen-areas done
note: You reviewed part one: the same script over these commands, each as every role, two people on two connections.

lane: 1121
role: build
branch: fix/fu-seen-buying
run_file: docs/runs/phase7/fu-seen-buying.md
wait_for: none
done_when: report: fu-seen-buying done
note: Your own area: the run file is the list. The branch is new, cut from join/two, where vs-buying stands joined (its migrations are 0490 to 0494 there). feat/vs-buying itself is done: nothing more goes on it.

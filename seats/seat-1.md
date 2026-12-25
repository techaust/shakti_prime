seat: 1
max_agents: 2
updated: 25-12-2026 09:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1145
role: build
branch: fix/fu-first-morning
run_file: docs/runs/phase7/fu-first-morning.md
wait_for: none
done_when: report: fu-first-morning done
note: Your walk was the best hour of this week; now build what story 7 asks for. The list and its words first ('report: fu-first-morning early check'), then go on without waiting.

lane: 1154
role: review
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: report: fu-files-certain done
done_when: review: fu-files-certain done
note: Can a paper still lie in the store with no row, or a row stand ready with no paper? Two runs beside each other in every order, a store that fails, answers late or lies, a sweep that reads half its rows. Above all: can the listing ever delete a paper somebody still needs?

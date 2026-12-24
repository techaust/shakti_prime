seat: 16
max_agents: 2
updated: 24-12-2026 08:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 891
role: fix
branch: fix/fu-visit-cancelled
run_file: docs/runs/phase7/fu-visit-cancelled.md
wait_for: none
done_when: report: fu-visit-cancelled fixes
note: First in line. Seat 11's review stands in the run file: M1 to M4 and L1 to L7, each with a test seen to fail. The lead's answers: M1, the message names the day the customer was told; when a move was not told yet, neither the move nor its new day is spoken of. M2, nothing is sent once the time the customer was told has passed: the office gets the notice to call. M3, a chat of a number out of use is no chat: the question says so before the press. M4, a refusal at once tells the office as a later one does. L2, the thread of the booking. L3, the project's people when whoever cancelled may get no notice. L4, no notice for an erased customer. L5 stays. Then origin/main (#483 and after), migrations after the last of origin/fix/fu-missing-papers (0465).

lane: 869
role: build
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: report: fu-lead-asker early check
note: Briefed and confirmed: a lead names the person who asked. Take in origin/fix/fu-erase-own (its fixes come from seat 8 meanwhile: take its pushes in) and origin/fix/fu-stock-lists (the line with the teams); number migrations after the erasure's. The early check as the brief has it, then stop.

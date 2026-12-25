seat: 12
max_agents: 2
updated: 25-12-2026 07:41 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1130
role: fix
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: none
done_when: report: production-only, the first round of mends
note: Your own slice. The lead's ruling of 25-12-2026 on seat 1's review: only the part under 'Now'. E1 first (no release can be built today), then E2. Seats 18 and 14 still review what empties: leave work.ts, back.ts, look.ts and command.ts as they are until the lead rules on theirs. The lead has ruled on E1 (the word 'E1, and the second round' at the end of the report): go on with it.

lane: 1118
role: build
branch: fix/fu-other-person
run_file: docs/runs/phase7/fu-other-person.md
wait_for: none
done_when: report: fu-other-person done
note: The brief is on the branch, cut from fix/fu-two-tabs. Begin with the early check (what the page sends, where it is refused, the test over every command) and report it as 'report: fu-other-person early check'; go on without waiting for an answer. Take in fix/fu-two-tabs whenever seat 11's fixes come (lane 1092): the same files.

lane: 1137
role: fix
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the first round of mends
done_when: report: production-only, the second round of mends
note: All of seat 18's and seat 14's findings by the lead's ruling of 25-12-2026: what empties, the look and the way back.

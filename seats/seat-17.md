seat: 17
max_agents: 2
updated: 23-12-2026 18:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 706
role: build
branch: feat/vs-money
run_file: docs/runs/phase7/vs-money.md
wait_for: none
done_when: report: vs-money early check
note: After fu-label-files' report, or beside it when the machine allows. Part 1 alone; part 2 is feat/vs-people later. Every mark (lead to confirm) is answered by visual-borders.md section 2, the rows money (on main): it holds where the brief says otherwise. The early check only: the reads 1, 2, 4, 6 and 10 with their EXPLAIN figures at volume, then 3, 5, 7, 8 and 9, each with its denied, wrong-company and narrower-scope tests and the reader parity. No screen: those wait for vs-shell. fu-money-confirm and fu-finance-speed are on main; vs-shared is on feat/vs-shared, in review: take it in by a merge commit. Any migration after 0440. The first commit moves part 2 whole to docs/runs/phase7/vs-people.md.

lane: 734
role: fix
branch: fix/fu-label-files
run_file: docs/runs/phase7/fu-label-files.md
wait_for: review: fu-label-files done
done_when: report: fu-label-files fixes
note: First in line, before vs-money, and small. Two Tier A reviews: seat 9's in the Review section, seat 19's on origin/review/fu-label-files-2 (copy it in word for word). Every finding of both, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. Where a choice is open take the one that deletes less and says more. The line is origin/fix/fu-shell-search (main with fu-group-writes and the search; migrations to 0445): take it, or main once it holds it, and number after 0445.

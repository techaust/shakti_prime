seat: 17
max_agents: 2
updated: 23-12-2026 19:11 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 734
role: fix
branch: fix/fu-label-files
run_file: docs/runs/phase7/fu-label-files.md
wait_for: review: fu-label-files done
done_when: report: fu-label-files fixes
note: First in line, before vs-money, and small. Two Tier A reviews: seat 9's in the Review section, seat 19's on origin/review/fu-label-files-2 (copy it in word for word). Every finding of both, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. Where a choice is open take the one that deletes less and says more. The line is origin/fix/fu-shell-search (main with fu-group-writes and the search; migrations to 0445): take it, or main once it holds it, and number after 0445.

lane: 746
role: build
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: none
done_when: report: vs-stock early check
note: The lead read your early check of the money area: excellent; overBudget() as one rule for both areas stands, the month's value at 183 ms stands and is noted for growth, and its screens wait for vs-shell. The four suites that cannot run twice are being mended in fu-aged-suites. After the label files' fixes (734): the stock area, part 1, the early check alone: its reads with their tests by role and company and their plans at volume; no screen. Every mark (lead to confirm) and question is answered by visual-borders.md section 2, the rows stock (on main): it holds where the brief says otherwise. The first commit moves the other parts whole to docs/runs/phase7/vs-returns.md and vs-buying.md. Start from origin/feat/vs-kit-more, which is the line (pull request 471: main, stock, calling, the Inbox, the phone; migrations to 0446); number after 0450.

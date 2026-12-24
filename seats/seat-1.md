seat: 1
max_agents: 2
updated: 24-12-2026 15:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 880
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: report: vs-sales done
done_when: review: vs-sales done
note: Opens when vs-sales is reported done. Tier A in what it shows of money. A quote and a dealer's order from the first press to the last by a person in a hurry on a slow line: what stands on the screen is what is stored, at every moment (your eye for that from the price lists); prices, tax and credit against the records by a script of your own; who sees a price, a limit, a margin; two people on one quote; a price list approved meanwhile. Then beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, by keyboard, with your own scores.

lane: 952
role: build
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: none
done_when: report: vs-home-work done
note: The early check is approved; the screens of the six homes are open. The lead's answers stand at the end of the report.

lane: 985
role: fix
branch: feat/vs-settings-people
run_file: docs/runs/phase7/vs-settings-people.md
wait_for: none
done_when: report: vs-settings-people last mends
note: Beside the six homes, short. Your round held in every race; four small things are left, N1 first. The lead's word stands at the end of the reports.

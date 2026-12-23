seat: 16
max_agents: 2
updated: 23-12-2026 12:52 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 649
role: review
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: review: fu-stock-truth done
note: Tier B, one review. Stock and money first: a dispatch, a count posted and cancelled, goods received short and over, a transfer, each pressed twice and refused half-way, with the ledger added up by hand; what the lists hid before and show now, by role and company; the questions name the right thing at the moment they are pressed. Then the store's day on a phone. The purchase order's approval with its three holds. Your build lane comes first when both want the machine.

lane: 661
role: build
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: report: fu-visits-end done
note: continue. The lead read your early check: very good, its three assumptions stand. Go on: point 2, the questions with the number of visits and who is told, the ended project's page, and the journeys. The queue is origin/fix/fu-imports-truth now (it holds pull request 454, which holds fu-projects-truth and fu-files-guides, then the sales slices): take it in; your migration is numbered after 0424 for now. Pictures of a dialog are made with its snap.ts, one project and one part at a time. Your review of the stock slice runs beside it.

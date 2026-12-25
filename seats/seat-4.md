seat: 4
max_agents: 2
updated: 25-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1003
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker people check
note: Your own points by the ways you found them, then 'Who asked?' as a caller in the middle of a call would use it.

lane: 1153
role: review
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: report: fu-told-whatsapp fixes
done_when: review: fu-told-whatsapp check
note: The four ways of M1, M2, the notices once each, and your sixty lives again, compared first.

lane: 1161
role: build
branch: fix/fu-sign-in-closes
run_file: docs/runs/phase7/fu-sign-in-closes.md
wait_for: none
done_when: report: fu-sign-in-closes done
note: Small and first: the setting, what stood on the other one, the words.

lane: 1162
role: build
branch: fix/fu-goods-and-money
run_file: docs/runs/phase7/fu-goods-and-money.md
wait_for: none
done_when: report: fu-goods-and-money early check
note: The early check alone: the table of an order's life, read from join/two, feat/vs-stock, feat/vs-returns and feat/vs-sales. No building yet; the lead says when.

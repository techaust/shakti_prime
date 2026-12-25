seat: 5
max_agents: 2
updated: 25-12-2026 07:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1111
role: review
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: review: vs-customers data
note: Start now. The data and the rights alone, beside seat 14's review of the screens: every read and every write of the area as each of the eleven roles, of one company and of two with different roles, on both pools; who sees a number, a chat, a price, a loan's amount, a paper, a colleague's customer; joining and separating at the same moment as an order, a payment or an erasure; the plans at 50,000 customers. The slice's own work is `git diff 33582219d HEAD`.

lane: 1135
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the matrix and the cost
note: Tier A, one of two: every role and company, two companies with two roles, changed roles, every agent, both pools, no context; every read of the early check's table before and after; the plans at 50,000 customers and 500,000 messages.

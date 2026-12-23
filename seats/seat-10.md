seat: 10
max_agents: 2
updated: 23-12-2026 08:48 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 587
role: build
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: report: fu-joined-customers done
note: continue. The lead read your early check: good, and the refused join of a customer with a payment is a find. Go on. (1) Point 3, what moves in the question before the join, with the numbers right for the reader (fu-sales-truth, on its own branch, changes the counts of the same card and question: read its fix lane's commits, share its words, and keep your lines small to merge). (2) The erasure: prove, then mend, that erasing a customer also erases every customer joined into them, through several joins, with the privacy suites' own way of checking; if the design (SECURITY, the privacy sections) says otherwise, stop there and say so. (3) Payments are an append-only ledger: show by test that no role, command or definer but the join and its undo can change a payment's customer, and that nothing else of a payment can change, a join included. (4) A fresh database made by the seat session, the three migrations folded where they can be and applied from nothing, and the whole security suite green on it. A notice that links to a joined customer's page is a follow-up of the lead's.

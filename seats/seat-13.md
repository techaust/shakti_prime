seat: 13
max_agents: 2
updated: 24-12-2026 05:59 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 838
role: build
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: none
done_when: report: fu-phone-keeps early check
note: Excellent: the fault in the camera of Check in was a real one. The six tests that fail by chance go to seat 19. Beside the customers' early check: the next piece of the phone, briefed and confirmed. Take in origin/feat/vs-field-2, and your point 3 with it (a photo that lands while a sync runs waits up to five minutes: the loop goes round once more by itself). The early check as the brief has it, then straight on to done.

lane: 865
role: build
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers early check
note: Yours again: good that you pushed what the limit left. Seat 8 had it for some minutes and stops; take in what it pushed. The note it had: Moved here on 24-12-2026: the seat that had it has stopped. After the check of the field app when that is due (770 comes first). Customers, the leads area's second part: the early check only: R8 to R13 with their tests by role and company and their plans at volume, crm.contact.add, and the table of the two lead forms' fields; no screen, those wait for vs-shell. Take in feat/vs-leads (its early check is approved: build on its names) and origin/main (#474: joined customers keep everything; migrations to 0451). fix/fu-customers-across (seat 16) changes the same lists for a team lead of several companies: take it in when it reports, and keep one way. fix/fu-lead-asker, briefed, will give a lead the person who asked: leave its place. Every mark is answered by visual-borders.md section 2, the rows leads and leads Q1 to Q6. Number after 0460.

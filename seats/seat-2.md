seat: 2
max_agents: 2
updated: 23-12-2026 21:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 770
role: review
branch: feat/vs-field
run_file: docs/runs/phase7/vs-field.md
wait_for: report: vs-field fixes
done_when: review: vs-field check
note: The check of the fixes, short: 1 in every way in (alerts, Back, a second alert, a lock and unlock) for each question, sheet and camera; 2, 3, 4 seen; then your scores again. Verdict: may it be prepared for the merge.

lane: 783
role: build
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers early check
note: After the check of the field app when that is due (770 comes first). Customers, the leads area's second part: the early check only: R8 to R13 with their tests by role and company and their plans at volume, crm.contact.add, and the table of the two lead forms' fields; no screen, those wait for vs-shell. Take in feat/vs-leads (its early check is approved: build on its names) and origin/main (#474: joined customers keep everything; migrations to 0451). fix/fu-customers-across (seat 16) changes the same lists for a team lead of several companies: take it in when it reports, and keep one way. fix/fu-lead-asker, briefed, will give a lead the person who asked: leave its place. Every mark is answered by visual-borders.md section 2, the rows leads and leads Q1 to Q6. Number after 0460.

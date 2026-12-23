seat: 19
max_agents: 2
updated: 23-12-2026 08:28 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 566
role: fix
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave fixes
note: Fix every finding of the review, critical, high and medium first, each with its test; a low one that is more than a few lines is reported instead. A finding that asks for a decision of the owner's is left, named in the report.

lane: 567
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: report: fu-hr-leave fixes
done_when: report: fu-hr-leave prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 585
role: brief
branch: fix/fu-customers-across
run_file: docs/runs/phase7/fu-customers-across.md
wait_for: none
done_when: brief: fu-customers-across drafted
note: A fix slice, Tier A: what a team lead who works in two companies sees under All companies. fu-sales-truth mended the lead list with readAcrossCompanies(); its review (finding 3) and early check found the same fault in the Customers list (listCustomers, actions/crm.ts:367: 0 customers under All companies, 1 in each company alone, and the words 'No customers yet'), the search (Ctrl K) and Duplicates. Read that run file with its review on fix/fu-sales-truth, vs-leads.md on feat/vs-leads (its part customers) and fu-shell-search.md on fix/fu-shell-search. Draft the brief: every read made once for all companies whose answer depends on the person's team in each, found by searching the code and not from memory (file and line, what it answers today, what it should); one way to mend them all, sorted by name and paged, with its cost; what stays wide and why; early check, tests by role and company with data, files owned, do not touch, review checklist. It starts once fu-sales-truth and fu-shell-search are on main. It runs beside your lane 566, which comes first.

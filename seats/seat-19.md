seat: 19
max_agents: 2
updated: 23-12-2026 17:40 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 680
role: build
branch: fix/fu-leave-cancel
run_file: docs/runs/phase7/fu-leave-cancel.md
wait_for: none
done_when: report: fu-leave-cancel early check
note: 22:25: an hour without a push: push what you have now, and a line of where you are at least every 20 minutes. Tier A. The owner has answered every question (23-12-2026), and point 6a holds two decisions more. fu-hr-leave, which you know, is in the queue: start from origin/fix/fu-hr-leave, which holds main and the whole queue; take main in once it holds it. Your migrations are numbered after 0434 for now. Points 1 to 6a below the screens with their tests, then stop at the early check. Your check of the joined customers comes first when it opens.

lane: 730
role: review
branch: review/fu-label-files-2
run_file: docs/runs/phase7/fu-label-files.md
wait_for: none
done_when: review: fu-label-files done
note: Tier A, the second of two; do not read the other's. It deletes files, by a worker and its definers. The rights first: what can system:workers now read or delete that it could not; can a wrong row, a changed purpose, a key made by hand or a second worker make it delete a file that is no label sheet, or one printed yesterday; every definer against null, another company, an agent and a person. Then the moments: a print, an open and the sweep at once in each order; the store answering slowly, not at all, or 'gone already'; the row and the bytes never disagree for good. The audit trail and the registers of retention agree with what it does; DATABASE, SECURITY and the retention table say 30 days. The plan of the sweep at 100,000 files.

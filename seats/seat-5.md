seat: 5
max_agents: 2
updated: 23-12-2026 14:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 627
role: prep
branch: feat/vs-kit
run_file: docs/runs/phase7/vs-kit.md
wait_for: report: vs-kit fixes
done_when: report: vs-kit prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453). deferred-menu.tsx, Button, cn() and the grid's Columns menu are in both: one way of loading a menu, theirs, with the kit's needs; new classes go into cn()'s table. /design has a lower limit there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 630
role: fix
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: report: fu-joined-customers fixes
note: Two reviews: yours in the Review section, seat 19's on review/fu-joined-customers-2: copy it in word for word first. Fix every finding of both, high and medium first, each with a test seen to fail. Seat 19's 1: an erasure marks every customer it reached, the ones kept for tax and the ones a single person left too, and no join or undo touches a marked one again; SECURITY's sentence then holds. Seat 19's 2 and 7, the lead's rule: people of one customer who have the same phone number and the same name by the product's own key are one person, for the erasure and for the person's copy alike; a different name on a shared number (a family's phone) is another person and stays. Its 3: a name is kept only for the customer's own tax record, whichever join brought it. Its 4: files never filed count, their bytes go, and what is kept for tax is listed. Its 5: the question says how many joined customers go too and that a wrong join is undone first. Its 6: the file's name goes with the file. Yours: 1 as you advise; 2 the claim follows its product; 3 an import's undo counts a live join as in use, 4 to 7 too. app.privacy_export_records(), app.import_accounts_in_use() and app.recon_candidates() from main's latest text. The whole security suite on a fresh database.

lane: 675
role: prep
branch: feat/vs-kit-more
run_file: docs/runs/phase7/vs-kit-more.md
wait_for: report: vs-kit-more fixes
done_when: report: vs-kit-more prepped
note: feat/vs-kit merges before it: take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

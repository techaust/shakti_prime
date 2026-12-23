seat: 2
max_agents: 2
updated: 23-12-2026 13:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 644
role: fix
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search fixes
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (sales assistants 0422 and 0423, sales), then origin/fix/fu-imports-truth (0424). Lane 622 ends here: its merge with the queue stands as pushed (556b0c7ad), its long checks are the prep's after these fixes, so stop them and start. The queue is now origin/fix/fu-ci-journeys: take it in. Seat 10's review is on review/fu-shell-search: copy it in word for word. Every finding 1 to 12, the two high ones first, each with its test seen to fail; every new screen of the visual build waits for this slice. 1: fix/fu-sales-truth mends the customer's page with customerScope(), reviewed and being prepared: take origin/fix/fu-sales-truth in, so that what the search finds opens, and add the journey as a team lead of two companies. 2: tried with a screen reader's tree at every press. 9: the focus goes back to the switcher here; asking before a changed form is left is vs-shell's. 11 with the search's own reads if it is a few lines.

lane: 645
role: prep
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: report: fu-shell-search fixes
done_when: report: fu-shell-search prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. The queue before this slice is one pull request now, 454 (origin/fix/fu-ci-journeys, which holds fu-projects-truth, fu-files-guides, fu-page-weight and itself): take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project and part (E2E_PART=1, then 2, if the branch has fu-ci-journeys) with --update-snapshots=changed, each on a fresh database; the comparing run is CI's. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

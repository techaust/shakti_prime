seat: 2
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 622
role: fix
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search on the queue
note: Good work. While seat 10 reviews (review/fu-shell-search), take the queue in, so that nothing waits after the review: merge origin/fix/fu-page-weight (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453, about to merge). It clashes in the Help button, the bell, screens/bell.ts, screens/help.ts and the design system: keep both, its DeferredMenu as the one way a menu loads, the bell in the first load only if its press is lost otherwise, and the switcher and the profile menu on the same part, so that a late menu never takes the focus there either. Renumber your two migrations after 0421. The new limits of js-budget.json are lower: none is raised; what you saved in the first load should give you the room. fix/fu-sales-truth holds across-companies.ts too: same file, letter for letter. Then the whole security suite on a fresh database the seat session makes, build, js-budget, unit tests, shell and deferred-menus journeys in three projects. Link the run file from the design system's lines on the search box.

lane: 644
role: fix
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search fixes
note: Seat 10's review is on review/fu-shell-search: copy it in word for word. Every finding 1 to 12, the two high ones first, each with its test seen to fail; every new screen of the visual build waits for this slice. 1: fix/fu-sales-truth mends the customer's page with customerScope(), reviewed and being prepared: take origin/fix/fu-sales-truth in, so that what the search finds opens, and add the journey as a team lead of two companies. 2: tried with a screen reader's tree at every press. 9: the focus goes back to the switcher here; asking before a changed form is left is vs-shell's. 11 with the search's own reads if it is a few lines.

lane: 645
role: prep
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: report: fu-shell-search fixes
done_when: report: fu-shell-search prepped
note: The queue before this slice is one pull request now, 454 (origin/fix/fu-ci-journeys, which holds fu-projects-truth, fu-files-guides, fu-page-weight and itself): take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project and part (E2E_PART=1, then 2, if the branch has fu-ci-journeys) with --update-snapshots=changed, each on a fresh database; the comparing run is CI's. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

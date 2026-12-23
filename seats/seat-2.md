seat: 2
max_agents: 2
updated: 23-12-2026 10:44 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 622
role: fix
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search on the queue
note: Good work. While seat 10 reviews (review/fu-shell-search), take the queue in, so that nothing waits after the review: merge origin/fix/fu-page-weight (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453, about to merge). It clashes in the Help button, the bell, screens/bell.ts, screens/help.ts and the design system: keep both, its DeferredMenu as the one way a menu loads, the bell in the first load only if its press is lost otherwise, and the switcher and the profile menu on the same part, so that a late menu never takes the focus there either. Renumber your two migrations after 0421. The new limits of js-budget.json are lower: none is raised; what you saved in the first load should give you the room. fix/fu-sales-truth holds across-companies.ts too: same file, letter for letter. Then the whole security suite on a fresh database the seat session makes, build, js-budget, unit tests, shell and deferred-menus journeys in three projects. Link the run file from the design system's lines on the search box.

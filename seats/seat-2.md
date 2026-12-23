seat: 2
max_agents: 2
updated: 23-12-2026 15:03 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 645
role: prep
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. The queue before this slice is one pull request now, 454 (origin/fix/fu-ci-journeys, which holds fu-projects-truth, fu-files-guides, fu-page-weight and itself): take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project and part (E2E_PART=1, then 2, if the branch has fu-ci-journeys) with --update-snapshots=changed, each on a fresh database; the comparing run is CI's. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 687
role: brief
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: brief: vs-settings brought up to date
note: Light, reading only, beside your prep, which keeps the machine. The brief was drafted this morning; bring it up to date with what is ruled since, changing this file alone: the borders page on main (docs/runs/phase7/visual-borders.md, its section 'Settled after this page was drafted' too), which holds where the brief says otherwise; fu-teams' brief and early check (fix/fu-teams): the Teams page, the Team field in Invite and in Change roles, the team on a person's own page, 'needs a team' among the facts, Team members renamed People; fu-group-writes (what is offered from one company); fu-settings-safety (the one guard, the questions, the list's waiting state); fu-shell-search (a person found opens their row); fu-phone-empty and the owner's answers of 23-12-2026 (a General and a Project Manager open Phones); vs-shell's settings list with three lines for the five people settings; and the points 'Goes to a visual slice' for settings in docs/fu-late-finds and docs/fu-late-finds-2. Mark each choice of the lead's as confirmed. No code.

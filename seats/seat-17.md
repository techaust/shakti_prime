seat: 17
max_agents: 2
updated: 23-12-2026 10:09 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 559
role: prep
branch: fix/fu-papers
run_file: docs/runs/phase7/fu-papers.md
wait_for: report: fu-papers fixes
done_when: report: fu-papers prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 611
role: brief
branch: fix/fu-aged-suites
run_file: docs/runs/phase7/fu-aged-suites.md
wait_for: none
done_when: brief: fu-aged-suites drafted
note: A small tests slice, Tier C: suites that fail on a database used before cost several lanes a run today. Known: alert-counts.test.ts and attendance-review on rows of the journeys' seed, sync.test.ts past 99 pages, orchestrator-scan on its own earlier project, salary-sheets likely on a year picked at random, inventory.test.ts and reader-parity.test.ts out of time on many hubs. Find each cause in the code on main and on fix/fu-test-suites (one it already mends is left out with its evidence), and any other of the kind by reading. Draft the brief: how each test makes its own rows or cleans them, or waits for no more than its own; no assertion dropped, no limit raised; the proof is the whole security suite green twice on one database after the journeys' seed. It starts once fu-test-suites is on main. Your own choices marked (lead to confirm). Lane 559 comes first. Change no other file.

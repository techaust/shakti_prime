seat: 20
max_agents: 2
updated: 23-12-2026 13:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 600
role: prep
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453) and renumber after 0421. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 673
role: brief
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: brief: fu-lockfile-judged drafted
note: A small slice, Tier A (the merge workflow; it needs the owner's label). fu-close-out-ci's last check (finding 2, in its run file on this branch): a pull request that changes pnpm-lock.yaml alone can send a package to a committed folder, an archive or an address, and --frozen-lockfile passes. Draft the brief: the merge workflow reads the lockfile at the base and at the head and judges only what changed: an entry of a registry package at a version with its integrity is ordinary (so a bump and a Dependabot group merge as today); link:, file:, a tarball address, a patched or a directory resolution, an entry with no integrity, a workspace link to a folder that is not one of our packages, or a file it cannot read whole waits for the owner. Try with the installed pnpm which entries it takes and which it refuses, offline, and say so; the size of the file on GitHub's API (is it given whole?); how jq reads the parts it needs without a YAML reader, or a small program of the repository that the workflow may run (and is then a checks file); every lockfile change of the last two months run through it. Early check, tests one look a case, files owned, review checklist, your choices marked (lead to confirm). Lane 600 comes first. Change no other file.

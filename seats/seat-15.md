seat: 15
max_agents: 2
updated: 23-12-2026 13:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 641
role: fix
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: none
done_when: report: fu-inbox-knowledge fixes
note: Every finding of your review, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. The keys act on the card that has the focus, whatever the list does meanwhile.

lane: 657
role: prep
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth on the queue
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. Short, beside your inbox fixes. Very good prep. The lead has taken the queue in (origin/fix/fu-sales-truth, which holds sales assistants and pull request 454) and joined docs/05-database.md; the migration is 0424. Prove the tree: typecheck, web, domain and db unit tests, lint of the folders you touched, build, js-budget (lower limits; none is raised). Your four pictures: 454 brought a snap.ts and two parts. imports-row-counts must not depend on where the last click left the page, as you say: the journey goes to the page's top before it (projects.spec.ts does so before its hold question), and the picture is made again in the three projects, each part whole on a fresh database; see that no other picture changed. A few lines of report, one push.

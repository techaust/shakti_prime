seat: 14
max_agents: 2
updated: 23-12-2026 13:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 642
role: prep
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: report: fu-inbox-knowledge fixes
done_when: report: fu-inbox-knowledge prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (pull request 453, unless main holds it by then) and renumber after main's last. The limits are lower there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 662
role: prep
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls on the queue
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. Imports, messaging, money and leave follow; the lead numbers what merges second. Short. Very good prep. The queue before this slice is one line of branches: pull request 454 (projects, files, lighter pages, the journeys in two parts), then sales assistants, sales and imports: origin/fix/fu-imports-truth holds them all. Merge it and renumber after 0424. By hand: actions/messaging.ts (fu-sales-truth narrows loadThread() to the customer's company for a team lead: that stays, and your openVoiceNote() with it), call-bar.tsx and lead-workspace.tsx (fu-sales-assistants holds each lead's call: its form, with your phone sentence in it), contract-values.ts (its values stand by area now), the documents. help-panel is pictured without the page's blocks there: remake yours. Then typecheck, the unit tests, the security suite once on a fresh database, build, js-budget (lower limits; none is raised), and the journeys messages, whatsapp-quotes, calling, converting, click-to-dial, channels, help in three projects. Link the run file from the design (phase2.md), never from a table's row of 05-database.md. One push.

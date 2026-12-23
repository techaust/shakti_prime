seat: 9
max_agents: 2
updated: 23-12-2026 14:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 668
role: prep
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm on the queue
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: origin/fix/fu-hr-leave holds them all, take it in and number after 0434. Short, beside your review of the phone. Very good prep. The queue before this slice: origin/fix/fu-imports-truth, which holds pull request 454 (projects, files, lighter pages, the journeys in two parts), sales assistants, sales and imports; messaging is being lined up beside you and takes its own numbers. Merge it, renumber after 0424, join tools/copy-lint/copy-lint.config.json (both sides' keys). The page limits are lower there, /hr/holidays, /hr/offices and /tally-checks among them: none is raised; a question too heavy loads with its form and not before the page. Your six pictures again with its snap.ts, which leaves out the page's blocks behind a dialog, each project's part whole on a fresh database; no other picture changes. Typecheck, the unit tests, the security suite once, build, js-budget. Link the run file from the design (phase5.md), never from a table's row of 05-database.md. One push.

lane: 681
role: brief
branch: docs/fu-late-finds-2
run_file: docs/runs/phase7/fu-late-finds-2.md
wait_for: none
done_when: brief: fu-late-finds-2 drafted
note: As docs/fu-late-finds was made this afternoon (read it first, with the four slices it became): the small faults found since 16:00 on 23-12-2026 that no slice or visual brief holds. Read every fu-* and vs-* run file's reports and reviews of today on its branch, and seats/tools/proposal-questions.txt on ops/seats from the line of 16:00 on. Each checked against the code of its branch, file and line; one already mended is left out with its evidence. One is known: app.documents_missing() answers which kinds of paper a customer lacks for any project id to anyone with projects.read (fu-test-suites). Sort into at most two fix slices with no file in common, by harm to a person first, and into 'goes to a visual slice' with its name; owner's questions apart with your advice. Lane 668 comes first. Change no other file.

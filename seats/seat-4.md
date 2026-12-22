seat: 4
max_agents: 2
updated: 22-12-2026 21:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 485
role: build
branch: design/system
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-system done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane system of the brief, on this branch only; the slug in the commit subjects is design-system. Run it beside your other lane.

lane: 487
role: build
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight done
note: continue. The early check is accepted. Build A, B, C, D, E and G, each its own commit with the test you named, then H, then F last. Your questions: (1) F last, yes; append-only lists other slices add to must still merge line by line, so keep each value's text as it is when you move it. (2) The new limits are the measured size plus 5 %, as TESTING says, and no limit may end above today's. (3) The error sentences are a slice of their own, later: leave them. On B: the setting is accepted though its author marks it experimental, with your comparison of every message kept as a test, so an update that changes or drops it fails loudly; say in next.config.ts how to turn it off. On D and H: when the menu's code cannot be fetched, the button must stay usable and say so; test it with the download blocked. Measure Home, Leads and Price lists again at the end with the same method and put the table in the report. Run the whole journey set for one project, since D and H touch 55 pages.

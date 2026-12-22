seat: 20
max_agents: 2
updated: 22-12-2026 21:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 479
role: build
branch: design/projects
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-projects done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane projects of the brief, on this branch only; the slug in the commit subjects is design-projects. Run it beside your other lane.

lane: 490
role: build
branch: fix/fu-files-guides
run_file: docs/runs/phase7/fu-files-guides.md
wait_for: none
done_when: report: fu-files-guides done
note: continue. The early check is accepted, the hour's wait included. Go on to points 2 to 5. On point 2, the test reads the trace files of a real build, so it belongs where the build has run (say where CI runs it, and change no workflow: ci.yml is fu-ci-journeys'; if it can run nowhere else, stop on that point only). On point 3, the hash covers the Markdown, the template, its styles and fonts, and two people asking at the same moment get one file, proved with two transactions; an older guide is retired as the proof pages are, so the new sweep takes its bytes.

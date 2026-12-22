seat: 3
max_agents: 2
updated: 22-12-2026 21:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 462
role: fix
branch: feat/sr1-sessions-lockout
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: report: sr1-sessions-lockout fixes
note: Tier A, the slice's one fix round. The list is the lead's triage at the end of the Review section, points A to L. Start with A and C, the two that block the merge, and push each point as its own commit. Do not take main in: the prep lane does. Run auth, mobile-auth, phase4-sweep, the domain's src/auth, the db's mobile-devices and all of the field app's tests on your slot before the report. Both reviewers read your fixes again after it.

lane: 475
role: build
branch: design/homes
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-homes done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane homes of the brief, on this branch only; the slug in the commit subjects is design-homes. Run it beside your other lane.

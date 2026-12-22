seat: 3
max_agents: 2
updated: 22-12-2026 21:29 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 462
role: fix
branch: feat/sr1-sessions-lockout
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: report: sr1-sessions-lockout fixes
note: Tier A, the slice's one fix round. The list is the lead's triage at the end of the Review section, points A to L. Start with A and C, the two that block the merge, and push each point as its own commit. Do not take main in: the prep lane does. Run auth, mobile-auth, phase4-sweep, the domain's src/auth, the db's mobile-devices and all of the field app's tests on your slot before the report. Both reviewers read your fixes again after it.

lane: 489
role: review
branch: fix/fu-dev-scripts
run_file: docs/runs/phase7/fu-dev-scripts.md
wait_for: none
done_when: review: fu-dev-scripts done
note: Tier C, one review. Your time goes to what could destroy work: the renumbering (which files it removes, a second run, a slice with a rename, an edited migration), the watchdog stopping another process, and the drain and Triage switch (only this machine's database, never a hosted one, Triage on again after every way of ending). Run the node tests and a renumbering on a scratch clone. Read progress-for-client.md as the client would: every sentence true today, by docs/10-status.md, and no person named. Run it beside your other lane.

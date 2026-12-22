seat: 3
max_agents: 2
updated: 22-12-2026 21:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 489
role: review
branch: fix/fu-dev-scripts
run_file: docs/runs/phase7/fu-dev-scripts.md
wait_for: none
done_when: review: fu-dev-scripts done
note: Tier C, one review. Your time goes to what could destroy work: the renumbering (which files it removes, a second run, a slice with a rename, an edited migration), the watchdog stopping another process, and the drain and Triage switch (only this machine's database, never a hosted one, Triage on again after every way of ending). Run the node tests and a renumbering on a scratch clone. Read progress-for-client.md as the client would: every sentence true today, by docs/10-status.md, and no person named. Run it beside your other lane.

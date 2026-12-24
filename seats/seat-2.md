seat: 2
max_agents: 2
updated: 24-12-2026 05:59 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 866
role: build
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: none
done_when: report: fu-phone-empty early check
note: Welcome back: your account had stopped, and your lanes went to other seats, which hold everything you had pushed. If you still have work of them that is not pushed, push it to rescue/seat-N-<slug> and say so in this lane's first commit; never to the slice's branch. The office empties a lost phone: briefed and confirmed. Take in origin/main (#475), origin/feat/vs-field-2 (the phone as it will be) and the teams' line (origin/fix/fu-stock-lists; migrations after 0460). fix/fu-phone-keeps (seat 13) changes sync/engine.ts and capture/drafts.ts beside you: do the office's side first, the phone's side once it has reported. The early check as the brief has it, then stop.

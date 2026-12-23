seat: 15
max_agents: 2
updated: 23-12-2026 06:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 536
role: build
branch: fix/fu-voice-fallbacks
run_file: docs/runs/phase7/fu-voice-fallbacks.md
wait_for: none
done_when: report: fu-voice-fallbacks done
note: continue. The early check is accepted, its assumptions too. One thing first: nothing claims a call while its transcription runs, so a redelivery and a person's try-again could each pay for one; let one claim it for a short time, and test the two at once. Then the screens and the points not started, with their journeys. Push at least every 20 minutes.

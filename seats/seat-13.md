seat: 13
max_agents: 2
updated: 23-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 535
role: build
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: report: fu-settings-safety done
note: continue. The early check is accepted, its assumptions too. Go on to points 3 to 10 with their journeys. One addition to point 5: fu-test-suites now refuses register, rotate, retire key, revoke and publish unless the person acts for all the companies (ADR 0016); the Tally connector screen offers them only then, and otherwise says in a sentence to choose All companies, or who can. The two races you met in handover.spec.ts: find the cause of the lost menu and of the missing notice, and fix them in the screen or the journey if each is a few lines, else report them.

lane: 607
role: review
branch: fix/fu-voice-fallbacks
run_file: docs/runs/phase7/fu-voice-fallbacks.md
wait_for: none
done_when: review: fu-voice-fallbacks done
note: Taken over from seat 5, silent for an hour: if it pushes findings to the branch, check and keep them. Tier B, one review. Look hardest at: the claim on a call's summary (a dead worker, a redelivery and a try-again at once, a hold that expires during a slow run: paid once, never lost); the two definers the migration redefines against main's latest; that a typed question can never reach Command; who sees voice spend and who may stop it. Confirm or refuse the builder's finding that a Command talk's cards never appear in a real LiveKit room (readMessage() in livekit-room.ts has no case for the worker's command message): if it is so, it is a finding of this review, to be fixed here.

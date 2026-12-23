seat: 11
max_agents: 2
updated: 23-12-2026 11:57 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 643
role: review
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: review: fu-settings-safety done
note: Tier B, one review. Start with what its builder could not show: the whole security suite in one run on a fresh database that the seat session makes. Then: every strong action, pressed twice, on a slow line, and refused; the leave guard, which is the one the whole app keeps (use-leave-guard.ts, leaving.ts), by a link, Back twice, a reload and a phone, against findings 4, 7 and 8 of fu-money-confirm's review (its run file on fix/fu-money-confirm); what a person of one company may still press on the shared Tally connector with fix/fu-test-suites taken in on a scratch branch; a changed tick and an unchanged save; the settings on a phone.

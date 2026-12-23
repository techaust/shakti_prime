seat: 6
max_agents: 2
updated: 23-12-2026 13:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 648
role: build
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: report: vs-shared early check
note: Tier A, the first slice of the visual build that other areas wait for. fix/fu-sales-truth is reviewed, corrected and being prepared: start from it (origin/fix/fu-sales-truth taken in by a merge commit) and from origin/fix/fu-ci-journeys, the queue; take main in once they are there. All four parts with their tests; there is no screen. Stop at the early check.

lane: 669
role: fix
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout fixes
note: Two reviews: seat 13's in the Review section, seat 9's on review/fu-phone-signout-2: copy it in word for word. Every finding of both, high and medium first, each with its test seen to fail and the random run again with the new steps. Seat 13's 1 first: a sign-out with a token replaced long ago ends the family, as a refresh with it does, and SECURITY says so. The brief's 'changes nothing' for another phone's token stands. Beside your build of vs-shared; this one comes first when both want the machine.

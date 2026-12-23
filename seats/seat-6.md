seat: 6
max_agents: 2
updated: 23-12-2026 13:20 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 669
role: fix
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout fixes
note: Two reviews: seat 13's in the Review section, seat 9's on review/fu-phone-signout-2: copy it in word for word. Every finding of both, high and medium first, each with its test seen to fail and the random run again with the new steps. Seat 13's 1 first: a sign-out with a token replaced long ago ends the family, as a refresh with it does, and SECURITY says so. The brief's 'changes nothing' for another phone's token stands. Beside your build of vs-shared; this one comes first when both want the machine.

lane: 672
role: build
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: report: vs-shared done
note: continue. The lead read your early check: very good; the names stand, and the readiness at 65 ms for 200 leads is accepted, its growth with the leads table noted for the next look at policies. Go on: the picture viewer and useHeld() whole, with their tests, the content-policy journey, leads and converting, and the whole-repository lint. main holds pull request 454 now, and origin/fix/fu-sales-truth is in its checks (pull request 456): take main in, and that branch until it merges. The seat session makes the database fresh. Your phone fixes (669) come first when both want the machine.

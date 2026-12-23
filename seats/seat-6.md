seat: 6
max_agents: 2
updated: 23-12-2026 09:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 557
role: prep
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: report: fu-ci-journeys fixes
done_when: report: fu-ci-journeys prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 593
role: build
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout done
note: continue. Your CI prep lane comes first. The lead read your early check: good. Point 3 is decided as you advise: the records pulled from the office leave the phone at every sign-out, all three ways, as soon as the app hears of it; unsent changes, photos and signatures stay in all three, and so do drafts where the person was not asked (the office, wrong PINs); at a person's own sign-out fu-field-jobs' rule names the drafts first. What stays is unseen by another person who signs in, as SECURITY says. Write the rule into SECURITY, INCIDENTS and the design. The app's half too: the sign-out with no signal keeps the ended sign-in's refresh token in the secure store alone, sends the sign-out when the signal returns, before anybody else's first call and at most until the token's own end, and then forgets it; the app drops its Firebase token at sign-out, so that an alert held for it does not arrive. Test each with the signal lost at every step, the app closed between, and another person signing in meanwhile. 'Sign out and empty' for a lost phone is a slice of its own, later.

seat: 6
max_agents: 2
updated: 23-12-2026 10:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 593
role: build
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout done
note: continue. Your CI prep lane comes first. The lead read your early check: good. Point 3 is decided as you advise: the records pulled from the office leave the phone at every sign-out, all three ways, as soon as the app hears of it; unsent changes, photos and signatures stay in all three, and so do drafts where the person was not asked (the office, wrong PINs); at a person's own sign-out fu-field-jobs' rule names the drafts first. What stays is unseen by another person who signs in, as SECURITY says. Write the rule into SECURITY, INCIDENTS and the design. The app's half too: the sign-out with no signal keeps the ended sign-in's refresh token in the secure store alone, sends the sign-out when the signal returns, before anybody else's first call and at most until the token's own end, and then forgets it; the app drops its Firebase token at sign-out, so that an alert held for it does not arrive. Test each with the signal lost at every step, the app closed between, and another person signing in meanwhile. 'Sign out and empty' for a lost phone is a slice of its own, later.

lane: 623
role: prep
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: report: fu-ci-journeys on the queue
note: Short, and before your phone lane. Very good prep. The queue before this slice is fu-projects-truth, fu-files-guides and fu-page-weight (pull requests 451 to 453): merge origin/fix/fu-page-weight, which holds main and all three. docs/09-testing.md: keep both sides' lines. Eleven pictures clash (project-hold-dialog, schedule-visit-clash, subsidy-return-dialog, visit-book-from-free-times): both sides changed them, so take neither, delete them and make them again in the Playwright image, each project's whole part on a fresh database as you did (a picture of a partial run may lack another journey's row); then see that no other picture changed. Any spec the queue added gets its place in the parts' list. Typecheck, the unit tests of web, build and js-budget. In CLAUDE.md's Tests section change 'one project at a time' to 'one project and one part at a time'. Link the run file from docs/09-testing.md, where it says how the journeys are split. ci.yml and turbo.json stay as reviewed. Push once at the end and stop: the owner's label counts only 15 minutes after the last push.

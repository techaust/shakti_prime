seat: 6
max_agents: 2
updated: 23-12-2026 17:29 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 725
role: fix
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: report: vs-shared fixes
note: First in line, before vs-leads, which stands on it. Two reviews: seat 16's in the Review section, seat 7's on origin/review/vs-shared-2 (copy it in word for word). Every finding of both, each with its test seen to fail where code changes. The lead's answers. Seat 16's: 1, the pump that was sized must be on sale, priced on a list in use and have a tax rate, else missing with one more reason, pump_unavailable; 2, the same details pressed twice within the hold act once with one key, other details take the place of the first; 4, keep the pointer in paused; 5, the two sentences change places as proposed; 6, openDocument answers contentType here, so a paper is signed once; 7, a test that mounts each hook. Seat 7's: 1, send gets the whole press with its time, and the time is no part of what makes a key; 2, the case as proposed; 3 as proposed; 4 with seat 16's 4; 5, the type says it, and tells later apart from closed if it costs one line; 6 and 7 as proposed.

lane: 726
role: prep
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: report: vs-shared fixes
done_when: report: vs-shared prepped
note: main of the moment you start (fu-test-suites is on it, migrations to 0441; this slice has none); integrate.sh in parts, then every journey, one project and part at a time, each on a fresh database, --update-snapshots=changed. No picture may change but by a reason you name. vs-leads takes this branch in when it reports.

lane: 705
role: build
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: report: vs-leads early check
note: vs-shared is done and very good: thank you. You know its names, so the leads area is yours, part 1 alone; part 2 is feat/vs-customers on another seat later. Every mark (lead to confirm) and the questions at the end are answered by visual-borders.md section 2, rows leads and leads Q1 to Q6 (on main): it holds where the brief says otherwise. The early check only: R1 to R7 with their tests by role and company and their plans at volume, the index's migration, the step quote_ready on vs-shared's rule, leadPageHref() and the two lists of props. No screen: those wait for vs-shell. Start from feat/vs-shared with origin/main (the line to 0438) and origin/fix/fu-voice-fallbacks (0439, 0440; its pull request runs) taken in; number after 0440. The builder's first commit moves part 2 whole to docs/runs/phase7/vs-customers.md, so the lead can give it its branch.

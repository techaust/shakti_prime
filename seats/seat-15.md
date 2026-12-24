seat: 15
max_agents: 2
updated: 24-12-2026 11:28 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 915
role: review
branch: feat/vs-kit-rows
run_file: docs/runs/phase7/vs-kit-rows.md
wait_for: report: vs-kit-rows done
done_when: review: vs-kit-rows done
note: Projects is built with great care, thank you. This opens the moment the shared parts are reported done, and comes before everything else, since every area waits for it: every page that uses a changed part, not only /design. Is anything lost that a card showed; the keyboard, a screen reader's words, twice the text, 320 px, a list of three hundred rows, one that is loading or empty. Findings the same hour, please.

lane: 916
role: review
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: report: vs-insight done
done_when: review: vs-insight done
note: Opens when Reports is reported done. As an Executive before a meeting, a General Manager, Accounts, a Team Lead: is each figure the one the page it leads to shows, for the same days and companies; what a person may not see, by its absence too; a month not closed, a company with nothing, midnight. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 938
role: fix
branch: feat/vs-projects
run_file: docs/runs/phase7/vs-projects.md
wait_for: none
done_when: report: vs-projects fixes
note: Beside the review of the leads. Your own area, with two reviews in hand and the lead's rulings at the end of the reports. S1 and S2 first.

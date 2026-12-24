seat: 15
max_agents: 2
updated: 24-12-2026 11:16 UTC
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

lane: 919
role: review
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: review: vs-leads data and rights done
note: Beside the print's fixes: start now. The second review of a Tier A slice, by data and not by eye: seat 4 looks at it as people at the same time, so write under a heading of your own and take in its commits. The slice's migration; loadLeadPage and every new read by each role that sees leads, of one company, another and both, against the tables asked directly; a lead given away, taken, merged, erased while it is open; the outcome taken back within ten seconds, by the wrong person, twice, after somebody else wrote, after the lead moved on; consent, do-not-disturb and the hours at the moment of the call and not of the page; an agent and a voice session on the same commands; what a chat's answer holds of a customer of another company. Then the plans at volume, once.

lane: 938
role: fix
branch: feat/vs-projects
run_file: docs/runs/phase7/vs-projects.md
wait_for: none
done_when: report: vs-projects fixes
note: Beside the review of the leads. Your own area, with two reviews in hand and the lead's rulings at the end of the reports. S1 and S2 first.

seat: 2
max_agents: 2
updated: 24-12-2026 09:30 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 887
role: build
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: none
done_when: report: fu-phone-empty done
note: Continue: the lead's answers stand at the end of the report.

lane: 904
role: review
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: report: vs-returns fixes
done_when: review: vs-returns check
note: Your fifteen findings by the ways you found them, the search over the lists, the product's place under the lock with two people at once, two roles in two companies, and the owner's 15 days. Then what the fixes brought with them. A fine review; the same eye again.

lane: 905
role: review
branch: feat/vs-projects
run_file: docs/runs/phase7/vs-projects.md
wait_for: report: vs-projects done
done_when: review: vs-projects done
note: Opens when Projects is reported done. As a Project Manager with thirty projects, a Field Engineer who sees their own, an Executive, Accounts and a Team Lead, of one company and two: a step done out of order, a paper missing, a customer who cannot sign, a loan that waits, a project on hold and cancelled, two people on one project. Is every date, step and paper on the screen what is stored; who sees a price, a cost, an identity paper, in every answer the browser gets. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 913
role: review
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: none
done_when: review: vs-settings-work done
note: Beside the lost phone, before the reviews that wait. As an Executive who changes a pipeline once a year, one who changes the list of call results at noon while forty people are calling, a General Manager of one company, two people on one form: does the page say whom a change reaches and from when, what happens to the leads, calls, papers and projects that stand on what is taken away, is what callers get a minute later what the page says. A website's key: who sees it, when, and where it stands afterwards. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

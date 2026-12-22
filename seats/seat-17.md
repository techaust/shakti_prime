seat: 17
max_agents: 2
updated: 22-12-2026 22:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 501
role: review
branch: review/fu-finance-speed-2
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: review: fu-finance-speed done
note: Tier A, the second of two independent reviews, on a review branch (seat 3 makes the other; do not read it). Your part is everything but the view's own conditions: the four policies against main's latest text; ageing.ts as one statement and job-costs.ts's anti-join giving the same rows and totals as before, on data with reversals, cancelled orders, empty companies and a month's edge; the two incentive functions against main's latest with one line added; the lock test really overlapping, and no new wait that could hold up a payment entered by a person during the close; the figures of finance.md run again on your slot.

lane: 503
role: build
branch: fix/fu-papers
run_file: docs/runs/phase7/fu-papers.md
wait_for: none
done_when: report: fu-papers done
note: continue. The early check is accepted with its three assumptions. For your three notes: (1) how long a label sheet is kept is the owner's question and is being asked; build no sweep. (2) scanning a package's label is not in this slice; name it in the report. (3) agreed: tighten the template's fallback. Go on to the two dialogs with their journeys, then points 2 and 4 to 10, each its own commit. fu-files-guides changes print/documents.ts and the guide's rendering at the same time and merges first: keep your changes in those files small. Run the whole test:security again, web included.

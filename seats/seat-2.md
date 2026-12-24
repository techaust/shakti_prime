seat: 2
max_agents: 2
updated: 24-12-2026 18:04 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 904
role: review
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: report: vs-returns fixes
done_when: review: vs-returns check
note: Your fifteen findings by the ways you found them, the search over the lists, the product's place under the lock with two people at once, two roles in two companies, and the owner's 15 days. Then what the fixes brought with them. A fine review; the same eye again.

lane: 930
role: review
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: report: vs-settings-work fixes
done_when: review: vs-settings-work check
note: Your fourteen findings by the ways you found them, two people on each of the five forms, the website's key once more, then what the fixes brought with them, and your scores. An excellent review.

lane: 953
role: review
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: report: vs-home-work done
done_when: review: vs-home-work done
note: Opens when the six homes are reported done. As a Store Manager at nine in the morning, an Inventory Manager, a Project Manager, a Field Engineer on a bad line, Accounts and HR, each on a busy, a quiet and a first day, of one company and two: is the first thing on the page the first thing to do; every number against its list, by a script of your own; what each may not see. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 965
role: build
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: none
done_when: report: fu-phone-empty done
note: The app's part, now: fix/fu-phone-keeps is written and pushed, no need to wait for its report. The lead's word stands at the end of the report.

lane: 1014
role: review
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: report: fu-phone-keeps early check
done_when: review: fu-phone-keeps done
note: The phone's saved work, on the real app and store: put it away, kill it, take its signal, fill its storage, change the person, update the app, at each step of a check-in, a claim, a photo and a report. Is anything ever lost, doubled, sent for another person or kept longer than said?

lane: 1037
role: fix
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: none
done_when: report: fu-told-whatsapp fixes
note: Your slice, one more round: M1 and M2 of the review and the small ones. pnpm db:docs with it. The review and the lead's word stand at the end of the run file.

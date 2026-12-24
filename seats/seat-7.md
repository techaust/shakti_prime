seat: 7
max_agents: 2
updated: 24-12-2026 23:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1067
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: review: vs-settings check
note: Moved here from seat 4, whose account waits for its limit; what it had written stands in the run file, go on from there. Start now; the reviews you follow stand in the run file with their scenarios, take each one again as it was found. The findings by the ways you found them, H1 through the engine on the day itself, then what the fixes brought with them, and your scores. An excellent review.

lane: 1074
role: fix
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: none
done_when: report: vs-visits fixes
note: Your own slice, first in line once a place is free. Seat 10's review and the lead's ruling on each finding stand in the run file: do them all.

lane: 951
role: review
branch: feat/vs-assistants
run_file: docs/runs/phase7/vs-assistants.md
wait_for: report: vs-assistants done
done_when: review: vs-assistants done
note: Opens when the assistants' screens are reported done. As a person who decides forty suggestions in a morning, one whose rights end at their own customers, an Executive, somebody who cannot hear and somebody who cannot see: does anything run before its ten seconds, twice, or after Undo; who sees what in Decided, in a file's text, in an answer of Ask; a customer's and a file's words as text alone; a talk refused by the browser, broken off, without signal. By data and rights first, then screen by screen beside the approved drawing and the 10/10 checklist, with your own scores.

lane: 1017
role: review
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: report: vs-insight fixes
done_when: review: vs-insight check
note: Your twelve points by the ways you found them, and your scores.

lane: 1045
role: review
branch: fix/fu-erase-assistants
run_file: docs/runs/phase7/fu-erase-assistants.md
wait_for: report: fu-erase-assistants done
done_when: review: fu-erase-assistants done
note: You drafted the brief: is every line of its two tables gone after both ways, at once and at night, and is nothing of another person's gone with it? The audit trail, a trace, a file's name written later, a draft in an inbox item, a chat with no customer.

lane: 1069
role: fix
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: none
done_when: report: fu-told-whatsapp fixes
note: Moved here from seat 2, whose account waits for its limit; go on from what is pushed. Your slice, one more round: M1 and M2 of the review and the small ones. pnpm db:docs with it. The review and the lead's word stand at the end of the run file.

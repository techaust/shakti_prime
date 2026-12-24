seat: 13
max_agents: 2
updated: 24-12-2026 13:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 871
role: fix
branch: feat/vs-field-2
run_file: docs/runs/phase7/vs-field-2.md
wait_for: none
done_when: report: vs-field-2 fixes
note: First in line, before fu-phone-keeps, which changes the same files: one agent for both, never two at once; commit what phone-keeps has, mend here, then take this branch into it. Seat 10's review stands in the run file, 13 findings: 1 and 2 are high. All of them, each with a test seen to fail. The lead's answers: 1 and 3, a claim the office has is changed and never made again, and what the office knows and what is typed here are shown side by side before either writes over the other. 2, what is being sent stays on the page until the office's own record of it is there, whichever keeper holds it. 4, the comparison is with what the phone knows now. 5, the check-in carries the office's time as the engine knows it, and the phone's beside it. 6 and 7, a job with no site, or one taken away, is named as that job and never becomes the office; the office side may need the job's id without a place: say so if it does. 8 to 13 as proposed. Seat 10 checks the fixes.

lane: 838
role: build
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: none
done_when: report: fu-phone-keeps early check
note: Excellent: the fault in the camera of Check in was a real one. The six tests that fail by chance go to seat 19. Beside the customers' early check: the next piece of the phone, briefed and confirmed. Take in origin/feat/vs-field-2, and your point 3 with it (a photo that lands while a sync runs waits up to five minutes: the loop goes round once more by itself). The early check as the brief has it, then straight on to done.

lane: 895
role: build
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers done
note: Continue: the lead's answers stand at the end of the report. After the field app's fixes where both need the machine. The customers' list and page, the duplicates, New lead and Walk-in customer as one form, each as the approved drawing has it, computer and phone, light and dark, with much, little and nothing on it, with no signal; a form asks before unsaved work is lost. Change nothing under components/shell or components of the kit: what is missing you report. Then the journeys, the pictures looked at beside the drawing, your scores against the 10/10 checklist with what keeps each from 10.

lane: 963
role: build
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: none
done_when: report: seat 13 alive
note: Light, at once, beside whatever runs: write one line under Report of this run file with the time, what runs now in each of your lanes, what each waits for, and push it with this subject. Then go on as before.

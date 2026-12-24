seat: 17
max_agents: 2
updated: 24-12-2026 08:39 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 897
role: fix
branch: fix/fu-missing-papers
run_file: docs/runs/phase7/fu-calls-lists.md
wait_for: none
done_when: report: fu-calls-lists on the line
note: First in line, short: this branch is pull request 485 (files brought in, the missing papers, the aged suites, on today's main), and GitHub's domain suite fails twice, both from files brought in, which you checked. 1, customer-merge-coverage.test.ts: two new ids with no foreign key are not decided in KEYLESS_IDS (say for each whether it can name a customer; if it can, a join must carry it). 2, lead-guard.test.ts, 'two jobs whose rows share new numbers in opposite orders both commit at once': since a batch looks its rows up again, one job comes back with rows held back. Decide by reading which is right for a person, and change the test only if the new behaviour is what the brief asks; say so. Then the domain suite whole on a fresh database, and push once.

lane: 831
role: build
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: none
done_when: report: vs-buying done
note: Continue: the lead's answers stand at the end of the report. After the stock area's screens where both need the machine. Take in origin/feat/vs-shell, whose fixes are done, and origin/main (#475), and change nothing under components/shell or components of the kit: what is missing you report. Each screen as the approved drawing has it, computer and phone, light and dark, with much, little and nothing on it, with no signal; a form asks before unsaved work is lost; a failure's sentence comes from useSayError() and useErrorWords() once #480 is on main. Then the journeys, the pictures looked at beside the drawing, your scores against the 10/10 checklist with what keeps each from 10.

lane: 877
role: review
branch: feat/vs-home
run_file: docs/runs/phase7/vs-home.md
wait_for: report: vs-home done
done_when: review: vs-home done
note: Beside the buying screens. Opens when Home is reported done. The page the owner looks at first, and every person every morning. As each of the eleven roles, with one company and four, on a busy day, a quiet one and the first day of all: does it say what to do now, in the order that matters to that person; does every figure open a list that shows the same number, checked by a script of your own; is anything told that the role must not know; what stands there when a part does not answer. Then beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with your own scores; and its speed with the volume of the spike.

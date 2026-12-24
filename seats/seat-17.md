seat: 17
max_agents: 2
updated: 24-12-2026 14:52 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 978
role: review
branch: feat/vs-kit-rows
run_file: docs/runs/phase7/vs-kit-rows.md
wait_for: none
done_when: review: vs-kit-rows done
note: First of all, now: the pull request waits for this alone, its pictures are made. Every page that uses a changed part, not only /design. Is anything lost that a card showed; the keyboard, a screen reader's words, twice the text, 320 px, a list of three hundred rows, one that is loading or empty. Findings the same hour, please.

lane: 923
role: review
branch: feat/vs-home
run_file: docs/runs/phase7/vs-home.md
wait_for: report: vs-home fixes
done_when: review: vs-home check
note: Your nineteen findings by the ways you found them, your script of figures against lists run again, a person with two roles in two companies, the team lead's first screen on a phone at the brief's volume. Then what the fixes brought with them, and your scores. A very fine review.

lane: 972
role: review
branch: fix/fu-person-leaves
run_file: docs/runs/phase7/fu-person-leaves.md
wait_for: report: fu-person-leaves done
done_when: review: fu-person-leaves check
note: Opens when it is reported done. DR1 to DR16 by the ways you found them, the way back, the night at close with Executives among those who left; then the screens as HR, an Executive of one company and of all, and the person who left, on a computer and a phone. A review that will have saved the group a bad morning.

lane: 973
role: fix
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: none
done_when: report: vs-buying fixes
note: Your own area, with two reviews in hand and the lead's rulings at the end of the reports. S1 and D1 first.

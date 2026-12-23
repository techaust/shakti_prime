seat: 5
max_agents: 2
updated: 23-12-2026 15:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 675
role: prep
branch: feat/vs-kit-more
run_file: docs/runs/phase7/vs-kit-more.md
wait_for: report: vs-kit-more fixes
done_when: report: vs-kit-more prepped
note: feat/vs-kit merges before it: take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 700
role: build
branch: feat/vs-labels-mail
run_file: docs/runs/phase7/vs-labels-mail.md
wait_for: none
done_when: report: vs-labels-mail done
note: Beside your prep of vs-kit-more, which has the machine first. Points 11 to 14: labels tried at their size, and one plain letter for every email. Everything it needs is on main (take it in first); fu-label-files (seat 17) changes how package label files are kept, not how a label looks: touch no file it owns, and take it in when it reports. The first commit takes points 1 to 10 out of the run file, which are part A's. Each label drawn at 203 dpi, its code read back, nothing outside its edge; each letter in light, in a mail program that shows text only, and with a long name and four companies. The 10/10 checklist of visual-build.md where it speaks of paper and words.

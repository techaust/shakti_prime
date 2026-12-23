seat: 12
max_agents: 2
updated: 23-12-2026 22:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 790
role: review
branch: feat/vs-field
run_file: docs/runs/phase7/vs-field.md
wait_for: report: vs-field fixes
done_when: review: vs-field check
note: The check of the fixes, short: 1 in every way in (alerts, Back, a second alert, a lock and unlock) for each question, sheet and camera; 2, 3, 4 seen; then your scores again. Verdict: may it be prepared for the merge.

lane: 800
role: prep
branch: feat/vs-public
run_file: docs/runs/phase7/vs-public.md
wait_for: none
done_when: report: vs-public pictures
note: Excellent fixes. The lead has taken main in (3e5a33a7c; en.json joined, no migration) and GitHub runs everything on it. GitHub cannot make a new picture, so yours are the pictures alone: on a fresh database, with e2e:snap in the Linux image, public.spec.ts, privacy.spec.ts and session.spec.ts, one project at a time, --update-snapshots=changed; each opened, the old ones no test names any more taken out. Changes elsewhere come from GitHub's run and are the lead's. Then git merge origin/feat/vs-public, commit, push once. A fault you see in a picture, you mend. Seat 20 checks the fixes beside this.

lane: 803
role: review
branch: review/vs-shell-1
run_file: docs/runs/phase7/vs-shell.md
wait_for: none
done_when: review: vs-shell first review done
note: In place of lane 780, which looked finished only because seat 11's review was merged into the branch with the same subject. Yours is still wanted: make review/vs-shell-1 from origin/feat/vs-shell and write there. First in line when the report is in. The frame every other screen will stand in, so with the care of an A; do not read the other review. As people: each of the eleven roles, with one company and four, computer, tablet, 400 and 320 px, light, dark, higher contrast, twice the text, by keyboard alone and with a screen reader's tree: finds every screen they may open in two presses, always sees where they are and the way back, never a screen that answers 'not found' from its own menu; the company's change with half-filled work; the phone's bar; the settings' list; the header's one place for actions; no signal, a slow network, a part that fails to load. Beside the approved drawing (docs/13-client-packs/design-proposal), page by page: name every difference. Score the frame, Settings and three ordinary old screens inside it on the ten points of visual-build.md.

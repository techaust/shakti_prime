seat: 10
max_agents: 2
updated: 23-12-2026 11:30 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 621
role: review
branch: review/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: review: fu-shell-search done
note: Tier B, one review, and every new screen of the visual build waits for it. By data first: what each role finds, with one company, with all, and as a team lead of two; nothing found that the person may not open, no count or name of it either; numbers, phones, villages, Hindi names, one letter, an apostrophe, a very long text. Then as a person: Enter never opens a thing not shown, late answers, by keyboard and by screen reader, on a phone; the change of company on a record's page, a list and a form with unsaved work; each part of the shell failing alone. The builder's assumptions are the lead's too: the everyday words stay out of en.json since nobody sees them. At the same time seat 2 takes main's queue into the branch: review the commit you start from.

lane: 639
role: fix
branch: fix/fu-voice-fallbacks
run_file: docs/runs/phase7/fu-voice-fallbacks.md
wait_for: none
done_when: report: fu-voice-fallbacks fixes
note: Finding 4, the lead's ruling: in a Command talk typed words may go on as a request, since nothing runs without its card and the person's own press, and typing is heard more surely than speech. What must hold, by a test: a typed question from the text box outside a talk never reaches Command; inside a Command talk the box says that what is typed is a request; the same checks, limits and refusals as for spoken words; the documents say it so. Every finding of the review, the High one on the Command cards first, each with its test; a low one that is more than a few lines is reported instead. And the line you left out: it is not behind the AI gate (docs/runs/phase7/ai-held.md on feat/ai-held, section 5, row 1), and the lead approves the words: voice_speech_failed, 'Abhi aapki awaaz sun nahi pa rahi hoon. Dikkat hamari taraf hai. Screen par likh dijiye.', as a template, its entry in TALK_PROMPTS and one line in fallBack() for the cause speech; no eval path changes (check with the workflow's own rule).

lane: 640
role: prep
branch: fix/fu-voice-fallbacks
run_file: docs/runs/phase7/fu-voice-fallbacks.md
wait_for: report: fu-voice-fallbacks fixes
done_when: report: fu-voice-fallbacks prepped
note: The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (pull request 453) and renumber after 0421. /voice has a lower limit there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

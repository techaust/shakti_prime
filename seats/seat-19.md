seat: 19
max_agents: 2
updated: 23-12-2026 09:58 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 567
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave prepped
note: The lead answered at the end of the Report section: first the board's one line with its test, then the prep. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 608
role: brief
branch: feat/ai-held
run_file: docs/runs/phase7/ai-held.md
wait_for: none
done_when: brief: ai-held drafted
note: The one held branch for changes to the AI agents' files (prompts, agent-defaults.ts, provider.ts, models.ts, eval sets and scripts, voice prompts: EVAL_PATHS in automerge.yml), which merge only once the owner's API key exists and an Agent evals run passes. Search every run file of phases 5 to 7 on main and on the open fix/ and feat/ branches, STATUS and the audits for a change of these files that was asked for, left out or put off, and gather them in one brief: the exact change and words, who asked and where (file and line), what it needs, the eval cases that prove it; what is already done on main left out with its evidence. One is known: the spoken line voice_speech_failed of fu-voice-fallbacks. Early check, tests, review checklist as the other briefs have. Your own choices marked (lead to confirm). Lane 567 comes first. Change no other file.

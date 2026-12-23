seat: 15
max_agents: 2
updated: 23-12-2026 11:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 595
role: prep
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth prepped
note: The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453, about to merge) and renumber after 0421, if you carry a migration. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 634
role: review
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: none
done_when: review: fu-inbox-knowledge done
note: Tier B, one review. First a fault fu-voice-fallbacks met on main: in one of six runs A approved a suggestion that was not the card with the focus, since the keys act on items[active] and not on the focused card (inbox-screen.tsx onKeyDown): say whether it can still happen here, by the question's own words too, with the list changing under the person's hands, a card that has just gone, the focus before the page is ready; it is to be fixed in this slice. Then: who opens a group's knowledge file, in every company, by the new definer and by every other road to the bytes; an archived recording's player and transcript; the customer's message on a card read by whom; Ask's address with someone else's conversation, Back and a late answer; the closeness limit's place, which must be set again on the real embeddings.

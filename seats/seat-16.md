seat: 16
max_agents: 2
updated: 23-12-2026 20:33 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 728
role: fix
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: report: fu-visits-end fixes
note: First in line, before fu-customers-across, and small. Two reviews: seat 8's in the Review section, seat 10's on origin/review/fu-visits-end-2 (copy it in word for word). The lead's answers to seat 10's: 1, a pick of an offer that is no longer open reaches the same rule as one refused by the visit tool: no promise in the reply, the person told as the brief has it. 2, and seat 8's 1, the help as proposed, projects.md too. 3, approving a reply that offers times, or gives thanks for a visit, of a project that has ended is refused with a plain sentence, and the card says why; nothing is sent. 4 and 6, sentences as proposed. 5, the words count visits and say 'the people of those visits who can sign in are told'. 7, such a rejection does not count against the Orchestrator's record, as for a project's end. 8 and seat 8's 4, one sentence in the question before an order is cancelled: its project and visits go too, and the engineers are told. Seat 8's 2 and 3 as proposed. No prompt, agent default or eval set changes. main holds the queue to 0441: take it in and number after 0443.

lane: 762
role: fix
branch: fix/fu-customers-across
run_file: docs/runs/phase7/fu-customers-across.md
wait_for: review: fu-customers-across done
done_when: report: fu-customers-across fixes
note: Two Tier A reviews: seat 2's in the Review section, seat 8's on origin/review/fu-customers-across-2 (copy it in word for word). Every finding of both, each with its test seen to fail. The lead's answers to seat 8's: 1 first, in the hit and on the lead that opens, on Converting too; 2, 3, 4, 5 and 7 as proposed; 8, 'Ask a General Manager or an Executive to merge them.' as a key of its own; 9 as proposed; 6 is a follow-up. Your own point 3 for the lead: a team lead of every company is offered to take a group tag off as the command allows, if it is a line. Then take main in (pull request 472 is on it; migrations to 0446); no migration here. fu-phone-signout waits for the owner's label and is not on main: right so.

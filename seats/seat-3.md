seat: 3
max_agents: 2
updated: 24-12-2026 10:42 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 874
role: build
branch: fix/fu-small-ones
run_file: docs/runs/phase7/fu-small-ones.md
wait_for: none
done_when: report: fu-small-ones done
note: A thorough check: thank you, and your findings 1 and 2 are in here. Eight small ones; what waits for another branch goes last.

lane: 906
role: review
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: report: fu-phone-empty done
done_when: review: fu-phone-empty done
note: Beside the small ones, opens when it is reported done. As somebody whose phone is lost, one who stole it, an engineer whose phone comes back after a week, an Executive told of it: what the phone still holds and shows at each moment, what the office is told and when, a notice twice or never, a phone of another company.

lane: 911
role: review
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: report: vs-buying done
done_when: review: vs-buying done
note: After the small ones, opens when Buying is reported done. As an Inventory Manager who orders for four hubs, a Store Manager, Accounts, an Executive: an order sent and changed, received in parts, too much, too little, broken, a vendor's price that changed, a vendor archived; who may see a rate, in every answer, file and letter. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 926
role: fix
branch: feat/vs-money
run_file: docs/runs/phase7/vs-money.md
wait_for: none
done_when: report: vs-money fixes
note: Beside the small ones, and first when both need the machine. Its builder has two other pieces under way, so this round is yours: the brief, the report and the review whole, then findings 1 to 3 first: a sum paid, matched or shown that is not the one the person read. The reviews that wait for you come after it.

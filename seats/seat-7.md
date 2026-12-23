seat: 7
max_agents: 2
updated: 23-12-2026 17:28 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 707
role: review
branch: review/vs-shared-2
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: review: vs-shared done
note: Tier A, the second of two; do not read the other's (seat 16, on feat/vs-shared). The code and what it opens: the content policy in a real browser with a made-up bucket, and with none set; can a page be made to fetch from elsewhere; the viewer's signed address in no log, history, storage or error report; an identity paper opened by the viewer always leaves its record; the ten-second hold when the page is left, the network goes, the clock is wrong, two tabs hold the same thing; the names and props the area slices will lean on, and whether each says what it does; what the readiness of 200 leads costs with 50,000 leads in the table, and the plan. Every sentence in en.json read as the staff would.

lane: 720
role: fix
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: review: fu-orders-without-prices done
done_when: report: fu-orders-without-prices fixes
note: The lead's answers to seat 15's review stand at the end of the run file (pull first). Two Tier A reviews: seat 15's in the Review section, seat 6's on origin/review/fu-orders-without-prices-2 (copy it in word for word). Every finding of both, high and medium first, each with its test seen to fail. The lead's answers to seat 6's: 2, the amount in a message sent by itself is not shown in the chat to whoever reads no order's amounts: the bubble says 'an amount' in its place, from the server, for the order's and the quote's message and any other template with a money field, in the chat, its search and every answer; what the customer got does not change. 3, Mark ready shows this role the delivery's total alone, never each line's value; the total and the challan stay, because the e-way bill and the challan need the goods' value by law and this role hands them over (the owner, 23-12-2026: a delivery's value stays). 4, SECURITY says exactly that. 5 as proposed. 6 and 8 here; 7 is a follow-up, named in the report. main holds the queue to voice (0440), fu-test-suites is 0441: take main in and number after 0441.

lane: 722
role: prep
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: report: fu-joined-customers prepped
note: Your check is excellent. The lead's answers stand at the end of the run file: N1 and the first half of N2 first, each with its test, then the prep. The line of the queue is origin/fix/fu-test-suites (pull request 468: main with everything up to voice; migrations to 0441) or main once it holds it; fu-group-writes and fu-shell-search come before you, so number after 0445 for now and take each in when it lands. Compare each function you redefine with the line's latest text, merges and erasure first; fu-test-suites' stricter sweeps meet your definers for the first time. Then the whole integrate.sh and every journey, one project and part at a time, each on a fresh database. The fixes of orders without prices (720) may run beside it when the machine allows.

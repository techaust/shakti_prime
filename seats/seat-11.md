seat: 11
max_agents: 2
updated: 23-12-2026 21:32 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 659
role: prep
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: report: fu-settings-safety fixes
done_when: report: fu-settings-safety prepped
note: 22:35: main holds the whole line now (papers, imports, messaging, leave, money, scope-null, the stock review, voice; migrations to 0440) and the kit: take main in, number after 0440. One guard for the whole app: yours stays. fu-money-confirm's leave-guard.ts and useLeaveGuard are on main: its claim form and any other user go over to yours here, its file goes, its tests stand against yours and none is lost. fu-stock-truth brings a third, still in its prep: whichever is second takes it over, so tell in the report which screens use what. The whole integrate.sh, then every journey, one project and one part at a time, each on a fresh database, with --update-snapshots=changed; the comparing run is CI's. Open every changed picture. Push after each part.

lane: 747
role: prep
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: report: fu-settings-safety prepped
done_when: report: fu-settings-safety on the line
note: Short. origin/feat/vs-kit-more is the line (pull request 471: stock, calling, the Inbox, the phone's sign-out, the second kit; migrations to 0446), and main once it is merged: take it in. It brings the third guard: components/procurement/leave-guard.ts with its test and order-form.tsx, which uses it. The order form goes over to your guard, that file goes, and its test's cases stand against yours, none lost; the shell can ask the form too. Two files clash: docs/08-design-system.md and packages/ui/src/cn-classes.ts. Then lint, types, unit tests, build and the page weights, and the journeys of purchase-orders, leave-guard and settings-safety alone; the lead gives the whole to GitHub's run.

lane: 781
role: review
branch: review/vs-shell-2
run_file: docs/runs/phase7/vs-shell.md
wait_for: none
done_when: review: vs-shell done
note: The second review; do not read the other. The code that twelve areas will build on: the one table of the menu against every permission and route (is any way in lost, is any shown that is refused, does the browser hold a name of what the person may not open); the header's parts and their contract (primary, secondary, more, back, badge, tabs, the count of unsaved changes, the bar at the foot), tried by writing a small page of each kind; what re-renders when the company, the page or a count changes; weights and first loads before and after on ten pages; the old screens' own headers inside the new frame; the journeys changed: was any made weaker. Then what the lead still wants of the frame and is not there: the header of a form (border 30), unsaved work asked before the company's change, search, voice and Sign out (fu-settings-safety's guard). Beside your preparation, which has the machine first.

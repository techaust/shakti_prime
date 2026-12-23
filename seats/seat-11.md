seat: 11
max_agents: 2
updated: 23-12-2026 16:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 659
role: prep
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: report: fu-settings-safety fixes
done_when: report: fu-settings-safety prepped
note: 22:35: main holds the whole line now (papers, imports, messaging, leave, money, scope-null, the stock review, voice; migrations to 0440) and the kit: take main in, number after 0440. One guard for the whole app: yours stays. fu-money-confirm's leave-guard.ts and useLeaveGuard are on main: its claim form and any other user go over to yours here, its file goes, its tests stand against yours and none is lost. fu-stock-truth brings a third, still in its prep: whichever is second takes it over, so tell in the report which screens use what. The whole integrate.sh, then every journey, one project and one part at a time, each on a fresh database, with --update-snapshots=changed; the comparing run is CI's. Open every changed picture. Push after each part.

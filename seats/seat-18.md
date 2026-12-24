seat: 18
max_agents: 2
updated: 24-12-2026 01:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 834
role: prep
branch: feat/vs-shell
run_file: docs/runs/phase7/vs-shell.md
wait_for: none
done_when: report: vs-shell on the line
note: Superb work, both rounds. First in line: put the menu on the line that goes to main before it. git merge origin/fix/fu-customers-across: it holds main (#475), the error sentences (#480: they leave every page, useSayError() and useErrorWords() are the only readers), the public pages, the settings' safety as it ended (keep src/instrumentation-client.ts and components/screens/history-first.ts from there; no script in app/providers.tsx, no window.leaveGuard), the teams and the customers across companies. Twelve files clash (the lead looked): e2e/design.spec.ts, en.json (keep both sides whole), design/page.tsx, parts-gallery.tsx, profile-menu.tsx, use-company-switch.ts, i18n/add-messages.tsx, client-messages.tsx, client-namespaces.test.ts, nav.ts, DESIGN, reader-parity.test.ts. What no conflict shows: Teams (/admin/teams) gets its line in the settings and in menu.test.ts for each role; the catalogue opens by anyOf in nav.ts, so staffMenu() reads anyOf; every new entry of nav.ts has an icon of yours; every new reader of errors.* moves; the pages new since (Teams, public) keep the header's rules; the js-budget line of /settings and of /admin/teams both stay, no other limit moves; the size of /leads. No migration of yours. Then typecheck, lint, all unit tests, build, js-budget, and in one project the journeys shell, leave-guard, teams, catalogue, orders-without-prices, admin and public. The pictures, about 450, are the lead's, from GitHub's run on your report; design-form is new, so make that one with e2e:snap in the three projects.

lane: 832
role: build
branch: feat/vs-settings-systems
run_file: docs/runs/phase7/vs-settings-systems.md
wait_for: none
done_when: report: vs-settings-systems early check
note: Superb work on the frame, both rounds. The lead joins it with the line and makes the pictures. Next: The early check alone: the reads and commands with their tests by role and company and their plans at volume; no screen, those come after. Every mark is answered by visual-borders.md section 2 (on main): it holds where the brief says otherwise. Take in origin/main (#475); number a migration after its last.

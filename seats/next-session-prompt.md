# Next lead session (the owner's PC, the owner's main account), written 20-12-2026: finish everything, then the polish

start the day. This is a PC day on the owner's main account: every rule of CLAUDE.md's PC day applies to this session (at most two agents here, one browser, every heavy command through the lock). Seats 1 to 4 run as cloud sessions on the owner's other accounts, under protocol v2.1, only once the owner starts them. The lead plans, writes the seat files, integrates, opens every pull request and reports. The next free lane is **438**.

## 0. What is decided (do not ask again)
- **The order of what is left** (DECISIONS, 20-12-2026; STATUS, In progress): (1) SR1 part two (#348) first, then SR1 sessions and lockout; (2) every open follow-up the code can do now, as slices; (3) the UI/UX design, for the owner's approval; (4) the UI/UX build, with the dashboard rebuilt and every screen held to the 10/10 checklist; (5) CL1 whenever the client's answers arrive, never waited for; (6) the production-only slice and G7; (7) production, each step on the owner's go-ahead.
- **No hosting before (6):** no trial on Amplify (ND5 dropped), no dev, staging or preview environment, no account opened. The trial's checks run on production's first deploy, before any staff use it.
- **`ANTHROPIC_API_KEY` is set at production's set-up**, not before. Agent-file changes (prompts, `agent-defaults.ts`, `provider.ts`, `models.ts`, eval sets, eval scripts) collect on one branch with `hold`; the 11-12-2026 model change goes there too.
- **The gates of Phases 3 to 6 are closed;** `currentPhase` is 7. The tooling check then lists Expo's plugin as due: ask the owner before installing anything.
- **GitHub holds no secret, variable or environment** (the owner's one-time exception, 20-12-2026); the 17-10-2026 rule stands again: the lead changes no secret, environment or ruleset.

## 1. Sync and prove the state first
1. `git fetch origin`; bring the main checkout to `origin/main` (the end-of-day documents of 20-12-2026 merged). CI on `main` green.
2. **Delete GitHub's old deployment records** (the owner's one-time exception of 20-12-2026; about 10,000 left, stopped on 20-12 at the owner's word to run it in this session): in the background, page through `gh api "repos/techaust/shakti_prime/deployments?per_page=100" --jq '.[].id'`; for each id, `gh api -X POST repos/techaust/shakti_prime/deployments/<id>/statuses -f state=inactive`, then `gh api -X DELETE repos/techaust/shakti_prime/deployments/<id>`, 2 seconds apart (about 1,200 an hour, under the 5,000-call limit); one retry after 30 seconds, then stop and report. It takes about 8 hours: the PC stays on and this session open. Done when `gh api "repos/techaust/shakti_prime/deployments?per_page=1" --jq length` answers 0.
3. A usage line from the owner (`usage: lead 5h … wk … · seat 1 …`), then the budget gate for the seats.

## 2. #348, SR1 part two (the lead, on the PC, first)
Take `main` into `feat/sr1-hardening` by a merge commit; renumber its migrations 0410 to 0413 after `main`'s last; check every function, constraint and key its migrations redefine against `main`'s latest (slice-integration §10); remake the 12 pictures (profile, set-password, the schedule board and visit booking per project) and verify every journey in the Linux image, one project at a time on a fresh database; Playwright's Chromium is on the PC now. Then `hold` off and ask the owner for `checks-ok` (`js-budget.json`).

## 3. The seats, alongside
- SR1 sessions and lockout (`feat/sr1-sessions-lockout`, run file `docs/runs/phase7/sr1-sessions-lockout.md`, briefed): its build lane once #348 merges, then a review lane on another seat.
- The lead sorts STATUS's open follow-ups into the code can do now, needs production, and waits on the owner or the client, then briefs the first group as slices (one run file each) and posts build and review lanes.
- Dependabot's #425: take it after #348 if its CI is green.

## 4. For the owner (ask in one message, as the work reaches each)
1. `checks-ok` on #348.
2. Sent yet? The client chase message (STATUS, Waiting on the owner).
3. The two GitHub settings: private vulnerability reporting, and secret scanning with push protection.

## 5. The seats' first messages (the owner pastes one into each cloud session, Opus 5.5 at high effort)
- Seat 1: `You are seat 1. Follow seats/readme.md on the branch ops/seats (protocol v2.1) from assignment 0, and run its loop until your seat file says END OF DAY.`
- Seat 2, 3 and 4: the same, with the seat's number.
- A seat that stopped: `You are seat <n>. Continue the loop of seats/readme.md on ops/seats from the last lane you finished.`

## 6. Standing rules, unchanged
Never push to `main`, force-push or delete a branch; the merge workflow merges; changes to the checks wait for the owner's `checks-ok` (only the owner adds it); nothing hosted and no installs without the owner's yes; secrets only through each service's console or the hidden-prompt scripts, never in chat. At the end of the day: the `end-session` skill (STATUS replaced, CHANGELOG per merged pull request, run-file headers, link check at bad 0) and the seat files set to END OF DAY.

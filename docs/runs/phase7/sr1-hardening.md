# SR1 part two: the hardening fixes (Phase 7)

| | |
|---|---|
| Branch | `feat/sr1-hardening` on GitHub, from `main` (after #325 and #327; last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): sign-in mails, a definer's check, a migration of channel policies |
| Usage | briefed 30-11-2026 07:30 UTC; builder on Opus 5.5 at high effort (the seat's own account) |
| State | briefed |
| Next step | the builder, to done |

## Brief
Fix the engineering findings of SR1 part one that need no owner decision. The findings, with their evidence and the fix the reviewer proposes, are in `docs/runs/phase7/sr1-security-review.md` (Report, Findings), on `main` once #328 merges and on `origin/feat/sr1-security-review` until then. Read `docs/04-architecture-appendix/asvs-l2.md` for each one's requirement.

1. **M2, mails when sign-in details change:** one mail per event (a password changed or reset, an authenticator app set up or removed, new backup codes), sent after the commit from the after hook that already writes the audit row (`SESSION_EVENTS` in `create-auth.ts`, `onPasswordReset`). Each mail says what changed, when (IST), and what to do if it was not them. The copy goes in `mail.*` of `en.json` and passes copy-lint. Tests on the console mailer.
2. **L8, `app.user_grants(uuid)`:** refuse a call made inside a request context for another person (`app.user_id() is not null and p_user <> app.user_id()`) in a new migration that carries every line of the function's latest definition. Add a security-suite test that a request cannot read another person's grants, and one that sign-in, which has no request context, still works.
3. **L9, JSON routes:** one helper beside `readTextWithin` answers 415 for a `Content-Type` other than `application/json`, used by every JSON route (`/api/v1/sync/push`, `/api/v1/auth/mobile/*`, `/api/v1/ingest/leads` and the rest the reviewer lists), with a test per route. `Content-Disposition: attachment` goes in the API answer helper for JSON answers.
4. **L12, Realtime channel policies:** a migration that creates the policies of `docs/04-architecture-appendix/realtime/realtime-policies.sql` when `realtime.messages` exists (`to_regclass`; a no-op on a Postgres without it, as locally), and drops the spike-only send policy. Add a readiness check that the spike policy is absent, and the channel-policy test the spike describes, where the local database can run it (else say so).
5. **L1, a person's own sessions:** Settings › Profile gains "Where you are signed in": the person's website sessions and phones with a Sign out per row, behind the current password, through commands (audited; people-only). A journey with axe.
6. **L3, the show-password toggle:** on each password field in `packages/ui` (sign-in, set-password, change-password), with a plain strength line (length and the breach check) under new-password fields. Copy in `en.json`.

Not in this slice: M1, M3 and M4 (the owner's), L4 (after LT1's measurements), L10 (with DP1), and L2, L5, L6, L7 and L11 (accepted or later).

Files owned: the mails' hook and copy, the new migrations, the JSON helper, the sessions panel, the password field.

Do not touch: DP1's files (`privacy_*`, Admin › Privacy), being built beside this slice.

Review checklist: each mail sent only after the commit, with no secret or code in it; `user_grants` refuses another person in a request and keeps sign-in working; every JSON route answers 415; the Realtime migration is safe where `realtime` is absent; a session's Sign out needs the current password and is audited.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1 and LT1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

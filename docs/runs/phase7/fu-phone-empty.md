# Sign out and empty, for a phone reported lost (follow-up)

| | |
|---|---|
| Branch | `fix/fu-phone-empty` on GitHub, from `main` `7760a9115` (last migration 0414) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it deletes a person's work for good, on a phone the office cannot see. Two reviews |
| Usage | the join by seat 14 (lane 1166), Opus 5.6 at high, 25-12-2026; the fix round by seat 14 (lane 1122), Opus 5.6 at high, 25-12-2026; brief drafted by seat 14 (lane 598), Opus 5.6 at high, 23-12-2026; the early check, the office's side and the app's part by seat 2 (lanes 866, 887 and 965), Opus 5.6 at high, 24-12-2026; the second look and the checks by seat 14 (lane 1095), Opus 5.6 at high, 25-12-2026 |
| State | joined with `join/two` twice; every check without a database passes; the journeys, then the suites, are running on two new databases |
| Next step | the suites and the journeys on a new database, then the lead takes it |

## Brief
A phone reported lost gets a second action beside **Sign out**: the office signs it out and has the app remove everything it keeps, the work not yet sent included. It comes from fu-phone-signout's point 3 and the lead's answer to it (lane 593): at every sign-out the records pulled from the office leave the phone, and unsent changes, photos, signatures and drafts stay. That is right for a person who still has the phone. On a lost one, what stays can name a customer and show their signature.

Read first: that slice's run file (`git show origin/fix/fu-phone-signout:docs/runs/phase7/fu-phone-signout.md`) and fu-field-jobs' (drafts; the same way), until they are on `main`; [INCIDENTS §19 and §20](../../runbooks/incidents.md#19-a-field-phone-is-lost-or-stolen), [SECURITY §2](../../07-security.md), Mobile, [ADR 0012](../../adr/0012-expo-watermelondb-offline-field-app.md), [phase 4 §6.4 and §7.4](../../03-roadmap-appendix/phase4.md#64-f1-field-app-foundation-and-mobile-sign-in), BLUEPRINT §8.7. Phase 7's design has no section for this slice; this brief is its design. Skills to load: `add-command`, `vercel-react-native-skills`.

**Read on 23-12-2026:** `main` at `7760a9115`; fu-phone-signout at `8497c29a2`, **still being built**, so find each name again and report what moved; fu-field-jobs at `47a0b2b41`; fu-group-writes at `b598fd826`.

**Needs, merged first:**
- `fu-phone-signout`: the sign-out by refresh token, the kept token (`owedSignOut`), `signedOutWork()`, `forgetRecords()`. This slice changes all four.
- `fu-field-jobs`: drafts (`src/capture/drafts.ts`, `forgetDrafts()`) and photos kept before their place is known.
- `fu-group-writes`: who may sign out whose phone, in the policy and in `revoke-device.ts`. This slice follows its rule.

A seat that starts before all three are on `main` reports `blocked`.

### What is true today
- **A phone hears only when it calls.** The app sends nothing while closed, and nothing from its lock screen either: `unlock-screen.tsx` calls the office only after a right PIN. So a finder who opens the app and does not know the PIN never lets it hear anything, until five wrong PINs sign it out.
- **A phone that has heard stops calling.** Once the office has answered a sign-out, the app forgets its token, so an order given later would never arrive.
- **The office knows less than is lost.** The Phones line counts the changes waiting to go and the photos waiting, as the phone said at its last sync (`x-field-status`). It leaves out changes in *Changes to check*, forms not finished, and the work of anyone else who used the phone.
- **Only an Executive can open Phones.** `field.device.revoke` is held by the Executive (all companies), the General Manager and the Project Manager (their companies), but Admin › Team members needs `admin.users.write` for the whole group (`apps/web/src/nav.ts`, `admin-users`). INCIDENTS §19 tells the Project Manager and General Manager to act there, and they cannot. F1's report asked about it on 27-11-2026 and I found no answer (*For the owner*, 1).

### What to build
1. **Who may do it.** The holders of `field.device.revoke`, for the same people as Sign out: no new permission, people only, never an agent (the lead confirms it). A lost phone cannot wait for a second role, and the same people read INCIDENTS §19. A person who works in several companies loses unsent work of all of them; the question says so. A person cannot empty their own phone from Settings › Profile, where Sign out stays as it is: they ask the office (the lead confirms it).

2. **The order, on the phone's row.** `mobile_devices` gains (the lead confirms the names):

   | Column | Written by | Says |
   |---|---|---|
   | `empty_asked_at`, `empty_asked_by` | the command | the order stands |
   | `empty_told_at` | the auth module | the phone was first answered with it |
   | `emptied_at` | the auth module | the app says it is done |
   | `emptied_changes`, `emptied_photos` | the auth module | what went, as the app counted it just before |

   - Checks: asked at and by together; an order only on a row signed out; told and emptied only after an order; the counts only with `emptied_at`. Each new check follows AGENTS §6 (`NOT VALID`).
   - `app_user` gets select on all of them, and update on the first two only; `app_reader` select. A guard trigger, not the policy alone, holds the rules, because two other update policies reach this row (`mobile_devices_sign_out_own`, `mobile_devices_account_change`): it takes an order or its withdrawal only from a holder of `field.device.revoke`, and never changes an emptied row.
   - A partial index on `device_id` for orders not yet carried out: the phone's calls look an order up by installation.

3. **Two commands**, both `field.device.revoke`, people only, by AGENTS §5.
   - **`field.device.empty`** (`id`, `confirm: true`): signs the phone out if it still is signed in, as `field.device.revoke` does, and sets the order, in one update. A row already signed out, by whoever, keeps its own time and reason. Refused with a plain sentence: no such phone; already ordered; already emptied; **someone else has signed in on the phone since** (`phone_used_by_another`, found by the guard, since `app_user` cannot read the installation id): the order is then given from that person's Phones.
   - **`field.device.empty.withdraw`** (`id`): takes the order back while the phone has not been told. The phone stays signed out. After `empty_told_at` it is refused: the phone may already be empty.

4. **What it says before it is done.** In the Phones sheet a phone signed in has **Sign out** and **Sign out and empty**; one signed out has **Empty this phone**, and one with an order not yet heard **Keep what is on it**. **Sign out and empty** and **Empty this phone** ask first, with `vs-kit`'s question if it is on `main`, else the dialog `fu-money-confirm` asks with; the red button is the serious one. Its words (the lead confirms it):
   > **Empty {phone}?**
   > Use this for a phone that is lost or stolen. If {name} still has it, press Sign out instead: what they have not sent then stays on it for their next sign-in.
   > Shakti Field removes everything it keeps on the phone, for every company and for everyone who used it. Work that has not reached the office is lost for good: changes, photos, signatures and forms not finished.
   > *On {time} the phone said {changes} and {photos} were waiting. There may be more since.* Or: *This phone has not said what is waiting on it, so there may be work it has not sent.*
   > The phone can be told only when Shakti Field is opened on it with a signal. Until then everything stays on it.
   > **Sign out and empty** (or **Empty this phone**) · **Keep it as it is**

   It also shows when the phone was last used, so a phone in use this morning is not taken for the lost one. It never says how much is lost, only what the phone last said. The rest of the phone (its own photos, other apps) is not touched, and the help page says so.

5. **How the phone hears it.** One new route, `POST /api/v1/auth/mobile/check`, with the phone's refresh token, installation id and app version; the answer is `{ ended, empty }` (the lead confirms the route in place of a new field on every refusal).
   - **It changes no sign-in:** nothing rotates or ends, no code is asked, and it answers no name. SR1's retry and code rules are not touched. `ended` is true only when the row that holds this token, now or before its last rotation, is signed out; any doubt is left to the refresh.
   - **`empty` is looked up by the installation id**, whatever the token: all it can do is make the phone that asks empty itself, and a phone whose last refresh was lost holds an old token. The first such answer sets `empty_told_at`.
   - **It answers an app below the oldest version too**, the only mobile route that does, or an old app on a lost phone would never hear. So its contract never changes after the first release. SECURITY says so. No app has been released yet, so no phone is without this.
   - The refresh's body limit and JSON rule, and caps of its own: 30 per phone and 600 per address in 15 minutes (the lead confirms it).
   - **When the app asks:** while the sign-in, unlock or update screen shows: at once, back on the screen, every 5 minutes, and every 30 seconds with no signal (`startSyncLoop`). An open app needs no question: its next call is refused as signed out, the sign-in screen comes up, and it asks there.
   - **After a sign-out the app keeps the ended token** in the secure store until someone signs in on the phone or it is emptied, whether or not work is left. Today it forgets it once the office has answered. The office accepts an ended token for nothing else.
   - **A locked phone told `ended` signs itself out**, so a plain Sign out now reaches a phone whose finder has no PIN, and the pulled records leave it too.

6. **What the phone removes.** Everything, for everyone who used it, never by a list of what to remove, so that a later slice's table or key is covered on the day it is added:

   | Where | What goes |
   |---|---|
   | The store (WatermelonDB, `shakti-field`) | the whole database: records, the outbox, photos' rows, signatures, and its own key-value part (every person's drafts, the cursor, the owner). `unsafeResetDatabase()` clears and compacts it |
   | Files | `photos` in the app's documents folder, whole; pictures the camera and the compressor left in the app's cache |
   | The secure store | every key but the marker below and the app's versions: tokens, PIN, name, email, the person's id, the installation id, and `shakti.alerts_asked`, which `push/alerts.ts` keeps by itself |
   | Alerts | the Firebase token (fu-phone-signout's `dropAlertToken()`) and the alerts still shown on the phone |
   | Memory | the session, the engine, the drafts, the one uploader (`forgetAppUploader()`) |

   The order of it, so that an app closed at any point goes on at its next start:
   - a. count what is unsent, everyone's: every outbox row, *Changes to check* included, and every photo the office lacks;
   - b. write a marker to the secure store: the ended token, the installation id, the counts. **From here nothing opens:** `start()` reads the marker before anything else;
   - c. end the session on the phone, so the engine, the uploader and an upload under way stop;
   - d. remove all of the table above, the installation id too, then **look again** (point 7);
   - e. tell the office, and try again until it answers; then forget the marker. A sign-in meanwhile goes ahead under a new installation id.

   A photo being kept, a change being saved or a draft being written while this runs must not land in the emptied store: extend fu-phone-signout's `StoreEmptiedError` from the pull to every write.

7. **What proves it.** After removing, the app reads its stores again: no row in any table of `fieldSchema`, no key in the store's key-value part, no file in the photos folder, no key in the secure store but the marker and the versions. Only then does it send the check again with `emptied: { changes, photos }`. The office records `emptied_at` and the counts when the token belongs to a row of that installation, once: a repeat changes nothing and is answered the same. If something is left, the app removes and looks again at the next try, and tells Sentry a fixed sentence with no value in it. Until it is clean nobody can sign in on it; taking the app off the phone and installing it again always clears it (`allowBackup` is off), and INCIDENTS says so.
   - **What this proves and does not:** it is the app's own word, from a phone in someone else's hands. It does not cover a copy made before, nor storage read with special tools. SECURITY and INCIDENTS say that.

8. **What the office sees.** On the phone's lines (final words are the builder's, plain):
   - ordered: "Asked to empty on {time}. The phone has not been reached yet.";
   - told: "Reached on {time}. It has not said that it is done.";
   - emptied: "Emptied on {time}. {changes} and {photos} not sent went with it.", in place of the "Waiting on the phone" line.

   On the phone, the sign-in screen says that the office signed it out and removed the work kept on it. Whoever presses the button tells the person first (INCIDENTS); no new kind of notice is built (the lead confirms it).

9. **The audit rows.**

   | Action | Actor | Holds |
   |---|---|---|
   | `field.device.empty` | who pressed | the person's id, `revokedAt` when it signed the phone out, `emptyAskedAt`, and what the office knew: changes, photos and when the phone said so (null when never) |
   | `field.device.empty.withdraw` | who pressed | `emptyAskedAt` before and after |
   | `auth.mobile.emptied` | the person whose phone it is, as the other `auth.mobile.*` rows | the two counts |

   No token, hash, installation id or phone name in any of them. Each gets its Activity log words, and the new auth event its line in `AUTH_AUDIT_EVENTS` and the allow-list of `redact.ts`.

10. **A phone found again.**
    - **Not reached yet:** the person keeps Shakti Field closed or the phone without a signal; the office presses **Keep what is on it**; the person signs in and their work is sent. If the phone was opened with a signal first, it is empty.
    - **Emptied:** the person signs in as on a new phone, and the first sync brings their records. The installation id was dropped, so Phones shows a new line, and the old line keeps its history.
    - **A sign-in while an order stands** is refused before the password or a code is read (`phone_to_empty`), so no code is spent: the app empties itself as in point 6 and sends the sign-in once more by itself, under its new id. This refusal counts as the phone having been told. The order is looked up again inside the sign-in's transaction, so that one given at the same moment is not lost. An app that holds no token any more empties itself just the same; its old line then stays "not reached" or "not said that it is done".

11. **Documents.** INCIDENTS §19 (which button when, telling the person first, the found phone, what is and is not proved) and §20's step 5; SECURITY §2, Mobile, with the version exception, the kept token and the limits, and §3.2's row; ADR 0012's two lines ("nothing is discarded without the engineer seeing it", "local data stays on the device until then"), with this one exception; API §3.1; DATABASE's `mobile_devices` row; phase 4 §6.4 and §7.4; ASVS 8.2.3; `apps/web/help/admin-users.md`; `pnpm db:docs`.

### Not in this slice
- **Reaching a closed app.** A silent message through Firebase could wake it, but the group has no Firebase project until the final phase, every sign-out clears the phone's address for alerts, and running with the app closed needs a package that is not installed (`expo-task-manager`). A slice of its own if the owner wants it.
- **A phone that empties itself after a time without the office.** It breaks ADR 0012's promise to an engineer who is offline for long (*For the owner*, 3).
- **Erasing the whole phone.** Only the app's own data; the rest is the phone maker's service.

## Early check
Points 2, 3, 5, 7 and 10 on the server, with their tests; no screen and nothing in `apps/field`. Then `report: fu-phone-empty early check`, and stop. **Commit these tests first,** each seen to fail before the code:
- **Database** (`packages/db/tests/security/mobile-devices.test.ts`): each role, in its company and another, gives and withdraws an order; a person on their own row and a holder of `admin.users.write` alone cannot; no request role writes told, emptied or the counts; no order on a phone someone else has signed in on; none changed after `emptied_at`.
- **Commands** (`packages/domain/tests/commands`): denied, wrong company and happy path for both; an agent refused; a phone signed in, signed out by the office, by itself and by an account change; the audit row with and without a report from the phone; a withdrawal before and after the phone was told.
- **Route** (`apps/web/tests/mobile-auth.test.ts`): a live, just rotated, long rotated, ended, foreign and unknown token; nothing rotated or ended by any of them; an app below the oldest version; 415, caps and no key pair; the first `empty` answer sets `empty_told_at` and a second leaves it; `emptied` with the phone's own token, a repeat, another phone's token (nothing recorded), and with no order; no token or id in a log or an audit row.
- **Two things at once,** on real Postgres: an order and a refresh, an order and the phone's own sign-out, an order and a sign-in on the same installation by the same and by another person, a withdrawal and the first `empty` answer. In no order does a phone end signed in with an order standing.

## The app's and the screen's tests
- **A phone filled by its schema, not by hand:** a row in every table of `fieldSchema`, drafts of two people, photo files, camera leftovers and every key of the secure store; after emptying, the test reads the raw stand-ins of the four stores and finds only the marker and the app's versions. A new table or key fails it if it stays.
- **The app closed after every single step** of point 6, with and without a signal, and started again: it never opens, never shows the PIN, ends empty and tells the office once.
- **Each screen hears it:** sign-in, unlock with no PIN typed, update, and an open app through its next call. With no signal nothing is removed, and it happens when the signal is back.
- **Writes on their way** (a photo, a change, a draft, a pull, an upload) leave nothing in the emptied store.
- **The plain sign-out is unchanged:** unsent work, photos, signatures and drafts stay, the same person finds them, another does not see them; a lock screen told `ended` signs out and keeps them.
- **`session-random.test.ts`** gets orders, withdrawals and the office's answers lost, with two new promises: no unsent work leaves without an order, and nothing is left once the phone has said `emptied`. Play a long range by hand and give it in the report.
- **Journey** (`field-phones.spec.ts`): the question with and without a report from the phone, the order, its withdrawal, an emptied phone's lines; axe; pictures of the question and of the sheet in all three projects. `team-member-phones` changes; the Linux baselines are the prep's.
- **`EXPLAIN (ANALYZE)`** of the phones list and of the order's look-up by installation.
- **Not provable on a seat:** the real SQLite file and Android's own storage, since the app's tests run on LokiJS and stand-ins. The report says so, with the steps for the pilot's phone (fill, empty, look with `adb`), for the lead to add to the exit-gate list.

## Files owned
- `packages/db`: `mobile_devices`' schema and this slice's migrations, `mobile-devices.test.ts`, its lines in the testing lists.
- `packages/contracts`: `commands/field/devices.ts`, `api/mobile-auth.ts`, the new route in `api/endpoints.ts`, the auth event, `privacy/coverage.ts` for these columns.
- `packages/domain`: `commands/field/empty-device.ts` (new), `queries/field/devices.ts`, their tests.
- `apps/web`: `src/auth/mobile-devices.ts`, `mobile-routes.ts`, the new route file, `src/actions/field.ts`, `components/users/phones-sheet.tsx`, `field-phones.spec.ts` with its seed, `mobile-auth.test.ts`.
- `apps/field`: `src/auth/session.ts`, `token-store.ts`, `signed-out-work.ts`, `api.ts`; a new `src/auth/empty-phone.ts`; the guard on writes in `src/sync/engine.ts` and `src/capture/drafts.ts`; the loop on the unlock and update screens in `app/_layout.tsx`; `src/test/phone-days.ts`.
- The document lines of point 11.
- Appended to only: both `en.json`, the command registry, `screens/audit.ts`, `redact.ts`, copy-lint's button keys.

## Do not touch
- The refresh, its 120 seconds and the 12-hour code (SR1); what a plain sign-out keeps (fu-phone-signout).
- Who holds `field.device.revoke`, `revoke-device.ts` and its policies (fu-group-writes); `users-screen.tsx` and who opens Team members.
- `profile.phone.sign_out` and Settings › Profile; the drafts' rules and the job screens (fu-field-jobs).
- How the engine sends and the uploader works, beyond stopping them; the look of any screen (`vs-field`, `vs-settings`).
- `package.json`, the lockfile, the workflows.

## Review checklist
- **Nobody's work goes by mistake:** no path empties a phone without an order standing for that installation: a lost or doubtful answer, an office in trouble, another phone's token, a guessed installation id, a withdrawn order.
- **Nothing stays:** each store of point 6 read in the code of the packages, not in this brief; the app closed at each step; a write under way.
- **No sign-in is weakened:** the new route rotates, ends and reveals nothing; the version exception reads no business data; the kept token opens nothing; no order lets anyone in or keeps a person out for good.
- **The words are true:** no sentence, on either side, promises that a phone was reached or emptied before it said so, or says that all lost work is known.
- **Who:** each role, company and policy by data, the two other update policies included; no agent; the found phone's three cases by hand.
- Nothing secret or personal in a log, an audit row or Sentry.

## For the owner
**Answered by the owner, 23-12-2026: yes, yes, no.** So this slice also builds:
- **Phones for a General Manager and a Project Manager,** for people of their own companies alone, by `field.device.revoke`, which they hold: a way in to a person's Phones that opens nothing else of Admin › Team members (no role, account, sign-in or invitation, by any read). fu-group-writes' rule stands: a phone of a person who works in a company of the request. INCIDENTS §19 then names them truly.
- **The register:** Sign out and empty, and a phone marked lost, offer an entry in DP1's register of incidents with what is known of the phone; "emptied on" closes its step when the phone says so. Nothing is sent to anybody by itself.
- **No phone empties itself** for want of contact.

1. **Should a General Manager and a Project Manager be able to open a person's Phones?** They hold the permission and INCIDENTS sends them there, but the page opens for an Executive only. Until this is answered, every lost phone waits for an Executive. Advice: yes, Phones alone and for their own companies' people, in a small slice of its own; meanwhile INCIDENTS §19 names the Executive.
2. **Is a lost phone entered in the register of privacy incidents (DP1)?** It can hold customers' places, the last four digits of a phone number, photos and signatures. Advice: yes, each time, with "emptied on" as its closing step; whether the Board and the customers are told is the legal adviser's question, with DP1's periods.
3. **Should a phone that never calls the office empty itself after some days?** Advice: no. It would destroy the work of an engineer who is long without a signal, which ADR 0012 promises to keep.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-phone-empty <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-phone-empty blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you** ([STATUS](../../10-status.md#in-progress), [the push plan](push-plan.md); each on its branch until it merges):

| Slice | Meets this one in |
|---|---|
| `fu-phone-signout` | **merges first**: `src/auth` of the app, `mobile-routes.ts`, `mobile-devices.ts`, SECURITY §2, INCIDENTS §19 and §20 |
| `fu-field-jobs` | **merges first**: `engine.ts`, `schema.ts`, the drafts, `settings-screen.tsx` |
| `fu-group-writes` | **merges first**: the sign-out policy on `mobile_devices`, `revoke-device.ts`, `mobile-devices.test.ts`, `field-phones.spec.ts` |
| `fu-test-suites` | merges before fu-group-writes; the suites' support files |
| `fu-page-weight`, `fu-shell-search` | `users-screen.tsx`, which this slice leaves alone; the page limits of Admin › Team members |
| `fu-messaging-controls`, `fu-voice-fallbacks`, `fu-settings-safety` | other sections of INCIDENTS |
| `vs-field` (part two owns `src/sync` and `src/capture`), `vs-settings` (redraws a person's phones) | not built yet: whichever comes second takes the other's parts. `vs-settings` must keep every button and sentence of points 4 and 8 |
| `vs-kit` | the question's part, if it is on `main` in time |
| `g7-go-live` | its guides and the pilot's checks name this action |

## Report

### Early check, 24-12-2026, seat 2 (lane 866)
Points 2, 3, 5, 7 and 10 on the server. No screen, no server action, nothing in `apps/field`. Skills loaded: `add-command` (`vercel-react-native-skills` is for the app's part).

**Base.** `origin/main` (#475), `feat/vs-field-2` and `fix/fu-stock-lists` taken in by three merge commits, with no conflict; the lockfile did not move. The three slices under "Needs" are in the tree. `main` has moved since (#478, #481): not taken in.

**Built**
- **The row** (`schema/mobile-devices.ts`, migrations `fu_phone_empty` and `fu_phone_empty_rls`, 0461 and 0462 here): the six columns, three checks added `NOT VALID`, the grants, and the guard trigger `guard_empty` (`app.mobile_devices_guard_empty()`).
- **The commands** (`commands/field/empty-device.ts`): `field.device.empty` and `field.device.empty.withdraw`, in the registry, with their Activity log words and error sentences.
- **The route** `POST /api/v1/auth/mobile/check` (`mobileCheckRoute`, `DeviceStore.check`), the audit event `auth.mobile.emptied` and its allow-list.
- **The sign-in** (`DeviceStore.toEmpty` and `signIn`): refused as `phone_to_empty` before the account's tries, the password or a code, and looked up again in its transaction.
- **Documents:** API §3.1, DATABASE's `mobile_devices`, SECURITY §2 Mobile (the office's side), the data dictionary. INCIDENTS, ADR 0012, phase 4, ASVS 8.2.3, §3.2's row and the help page wait for the buttons and the app they describe.

**Tests,** committed first (`b20144e95`), each new one seen to fail before the code:

| Suite | New cases | Now |
|---|---|---|
| `packages/db` `mobile-devices.test.ts` | 9 | 19 pass |
| `packages/domain` `empty-device.test.ts` | 7 | 7 pass |
| `apps/web` `mobile-auth.test.ts` | 18 (10 of the route, 2 of the sign-in, 6 of two things at once) | 78 pass |

Written with or after the code: a case of `phase4-sweep.test.ts` for the route, and one that pins the two shapes of its contract. The new commands stand in the agent refusal sweep and the shared-writes list.

Two faults put into `signIn` on purpose (no second look; the rows not held) each fail the two races of an order and a sign-in.

**Checks**
- `pnpm typecheck`: 12 of 12. `eslint --max-warnings 0` on every folder touched: clean (`packages/domain` in its touched folders). `pnpm format:check`, `pnpm copy-lint`: clean. `pnpm db:generate`: nothing to migrate.
- `pnpm test:security`: db 121 files, 3,915 pass; domain 209 of 210 files, 3,457 of 3,458 pass; web, run on its own since the domain's failure stopped it, 79 files, 946 pass, 3 skipped. The one failure is `orders-without-prices.test.ts` ("no money, in any answer"): it took a hub's random id for a figure. Alone it passes (29 of 29). `main` has a fix for ids taken for figures (`2a730ec42`, #481), not in this tree.
- Unit tests: contracts 384 (and one added since), db 240, domain 4,437, field 659, copy-lint 20, web 3,123 with 1 failure, not this slice's (below).
- `pnpm build` passes; `js-budget`: every page within its budget (138).
- `check-doc-links.py`: one broken path, in `fu-label-files.md`, not touched here.
- Not run: the whole-repository lint (for `done`), and any journey, since no screen changed.

**`EXPLAIN (ANALYZE)`,** 20,000 phones, as the table's owner (the auth module's own policy is `using (true)`): each look-up by installation is an index scan on `mobile_devices_device_idx`: the order told now 0.07 ms, the order standing 0.02 ms, the token 0.03 ms, the guard's "someone since" 0.02 ms. The phones list is not changed yet.

**What moved since the brief**
- `mobile_devices` gained nothing meanwhile. `revoke-device.ts` answers `device_outside_scope` for a phone the caller sees and may not change; the new commands do the same.
- The migrator refuses an edited migration that was applied, so while building I took my own 0462 out of this slot's database by hand and let it run again. The seat then made the slot's database new (24-12-2026): every migration applied from empty, and this slice's own suites passed on it (database 19, web's `mobile` files 85, and domain's `device` and `orders-without-prices` files 66). The full suites have not run on a new one.

**Decisions the brief did not settle**
1. **The index** is on `device_id` for every row, not only for orders not yet carried out: the phone's token and the refusal of an emptied installation look up signed-out rows by installation too. One index in place of two.
2. **"Someone else has signed in since"** counts a person signed out again since: the order goes to the last person who used the phone, whose work is the newest on it.
3. **An installation that was emptied never signs in again** under its old id (`phone_to_empty`). The app has dropped that id, so this only stops a phone that did not.
4. **"It is done" is recorded only of an order the phone was told.** A phone that says so before is told now instead, since it cannot have carried it out.
5. **The check needs no key pair:** it signs nothing, and a lost phone should hear even while the keys are missing.
6. **One sign-in at a time on an installation** (an advisory lock). It closes the last gap for an order, and mends a fault that was there before: two people signing in at once on a new installation got one failure.
7. An order's refusals have their own sentences (`phone_missing`, `phone_empty_asked`, `phone_empty_not_asked`, `phone_empty_told`, `phone_emptied`, `phone_used_by_another`).

**For the app's part to know**
- Any 200 answer to `emptied` closes the marker, whatever `empty` says: with a token the office cannot place, nothing is recorded and `empty` stays true for the old id.
- A sign-in refused with `phone_to_empty` counts no try of the account, but one of the address's 30.
- The counts are at most 1,000,000 each.

**The owner's answers: what is server work.** None of it is built.
- **Phones for a General Manager and a Project Manager.** `users_read` shows a person only themselves without `admin.users.write`, so they cannot read whose phones they are. It needs a narrow read (a definer: id, name and phones of people of the request's companies, for `field.device.revoke`), its test, then the menu entry and page. The phones, the commands and the policies already serve them.
- **The register.** **A question for the lead:** `privacy.incident.record` needs `privacy.write`, which only the Executive holds, and a Project Manager cannot even read the register. Who makes the entry when a Project Manager empties a phone? My advice: the order offers the entry to an Executive, and to the others says to tell one; no permission moves. "Emptied on" closing its step needs a link from the incident to the phone, and a definer the auth module calls when the phone says it is done; an incident is of one company, so the entry asks which.
- **No phone empties itself:** nothing to build.

**Clashes to expect with `fix/fu-phone-keeps`** (read at `66e127e70`, still being built)
- It does not touch `mobile_devices`, and none of its contracts are mine. In the app it changes `sync/engine.ts` and `capture/drafts.ts`, as planned.
- Both add to the ends of the same lists: `en.json`, `screens/audit.ts`, the command registry, `domain/src/index.ts`, `shared-write-commands.ts`. In the documents it changes other lines.
- Its migrations are 0455 and 0456 on that branch, the numbers the teams' line uses: whichever comes second renumbers.

**Not mine, seen on the way:** `apps/web/src/components/finance/expense-words.test.tsx` fails on this tree. `main` holds the test, and `feat/vs-field-2` gives the phone two more words for a claim (`onPhone`, `toSend`); neither file is changed here.

**Left for the next lane:** the Phones sheet with its question and lines, `listMobileDevices` with the order's state, the two server actions, the role page's words for `field.device.revoke` ("Sign people's phones out of the field app" now says too little), the app, the journey, the owner's answers and the rest of the documents.

### 24-12-2026, the lead's answers to the early check

Approved, the seven decisions too: 6 mends a real fault. **The register:** as you advise, no permission moves. An Executive is offered the entry when they order it; when somebody else does, every Executive of the company gets a notice that a phone is being emptied, by whom and whose, which opens the register with the entry filled in. "Emptied on" closes its step by the link you name. **Phones for a General Manager and a Project Manager:** the narrow read as you describe it, then the page. Then the whole of what is left, the app's part once `fix/fu-phone-keeps` has reported. `origin/main` (#481) is taken in, and `origin/feat/vs-shell` for the page.

### 24-12-2026, seat 2 (lane 887): the office's side, built; not the done report
**Waiting:** the app's part (`fix/fu-phone-keeps` has not reported), then the full suites.

- **Taken in:** `origin/main` (#481) and `origin/feat/vs-shell`, by merge commits. Skill loaded: `add-command`.
- **Built:** the incident's link to a lost phone and its "emptied on", written by triggers alone (0463, 0464); the notice `phone_being_emptied`; `listPhonePeople()` and `getIncidentPhone()`; People › Phones (`/hr/phones`, a tab of Staff); the phones sheet with the question, the order, its withdrawal and the register's link; the register's form filled in from the phone; the help pages; INCIDENTS §19 and §20, SECURITY §2 and §5, DATABASE, phase 4 §6.4, ADR 0012. ASVS 8.2.3 and phase 4 §7.4 say that the app does not ask for the order yet; both lines change with the app's part.
- **Tests added:** `phone-register.test.ts` (12), cases in `privacy.test.ts` and `mobile-devices.test.ts` (50 in the two files), the sweeps' lines; the journey `field-phones.spec.ts` with its seed (five cases in each project). The new cases were written after their code; taking the row lock out of the incident's trigger failed the case of two things at once, and it was put back.
- **Checks:** contracts 385, db 242, domain 4,437 unit tests pass, copy-lint 20, web 3,225 of 3,228 with 1 skipped and 2 failed (`expense-words.test.tsx` is vs-field-2's words; the one of this slice, an unnamed audit field, is fixed and its file passes). Security suites: db 3,911 of 3,917, domain 3,473 of 3,475, web 955 of 959 with 3 skipped; the lists this slice had to join are filled and their files pass; `fail-closed.test.ts` counted the assistants an earlier domain run had left on the database, and passes on a new one (392 of 392, run by the seat with every migration to 0464 applied from empty). The whole-repository lint, typecheck of db, domain and web, `format:check`, build and js-budget (140 pages) pass.
- **`EXPLAIN (ANALYZE)`**, 2,000 people more with two phones each, as a General Manager on the reader: the first page of Phones 11 ms (`mobile_devices_user_device_unique`, `user_entity_roles_entity_idx`), by a name 5 ms, one person's phones 0.5 ms; the order by installation, among 20,000 phones, 0.02 ms (`mobile_devices_device_idx`).
- **Decided here:** no definer for the narrow read, since names, companies and phones are readable under their own row security; one open incident a phone and company; an entry can be made only while an order stands; a closed incident still gets its "emptied on"; the notice goes out once an order to each Executive, in each company of the request the person works in, and to nobody when the giver keeps the register; the audit field is `lostDeviceId`, since a name with "phone" in it is masked.
- **Journeys,** on the new database: `field-phones`, `privacy`, `admin`, `notifications`, `shell`, `hr`, `help`, `access`, `deferred-menus`, `content-policy`, `teams`, `field-notices`, `sign-ins` and `error-words`, all three projects, pictures not compared: 387 passed, 34 skipped. The first run found one fault, mended: two buttons of the phones sheet had names for a screen reader without the words on them.
- **Pictures, for the prep.** Changed by this slice: `team-member-phones` (a second phone, the new button), `hr-people` (the tab Phones) and `notification-settings` (the new notice's row). New: `hr-phones` and `phone-empty-question`. Never made, from vs-shell: `settings`, `person-menu`, `menu-tele-caller`, `menu-executive`, `phone-bar`. With pictures compared, 42 cases of the three projects stopped at one, `hr-people` and `notification-settings` among them; for the rest, this machine smooths text otherwise than the baselines (seen on `not-found-tele-caller`; `privacy-notice` and `companies`, which this slice does not touch, differ too), and `hr-shifts` also holds the shifts earlier projects added. Not each was looked at, so the prep's run in the image decides.
- **For the lead:** `apps/web/js-budget.json` has a line for `/hr/phones` (189.2 kB measured, 199 kB allowed), so the pull request needs the owner's `checks-ok`. `apps/web/src/components/finance/expense-words.test.tsx:57` fails from vs-field-2's words, not touched here (web's unit tests: 3,226 of 3,228 pass, 1 skipped).

### 24-12-2026, the lead: the app's part begins now

`fix/fu-phone-keeps` is written and pushed whole (`cd8802da1`: a type error, a lint error and its suites are what is left), so there is nothing to wait for: take `origin/fix/fu-phone-keeps` in as it stands and build the app's part on it, then take its later pushes in before the suites. The two sides merge together, since an order no phone obeys must not be offered. `feat/vs-people-hr` draws the staff list anew: *Phones* keeps its tab there. Then `report: fu-phone-empty done`; seat 3's review opens on it.

### 24-12-2026, seat 2 (lane 965): the app's part, built; the journeys wait for a fresh database

Skills loaded: `add-command`, `vercel-react-native-skills`.

- **Taken in, by merge commits:** `origin/main` with #488 (last migration 0473) and `origin/fix/fu-phone-keeps` up to `9f84a6ae3`. The migrations moved: phone-keeps' to 0474 and 0475, this slice's to 0476 to 0479 (its earlier reports say 0461 to 0464).
- **Built in `apps/field`:**
  - `src/auth/session.ts`: `checkWithOffice()` (goes on with an emptying, says that it is done, else asks; a locked phone told `ended` signs out and keeps its unsent work); the emptying itself, one at a time: count, write down, end the sign-in, remove, look, tell. No sign-in until nothing is left; one refused with `phone_to_empty` empties the phone and is sent once more as a new installation.
  - `src/auth/empty-phone.ts` (new): the store with its key-value part and its log, the photos and the cache whole, the look, the Firebase token, the alerts shown; each looked at again. `src/sync/store-emptied.ts` (new): no write begun before an emptying lands, asked inside the writer; used by the engine, the drafts, the uploader and the signature.
  - `token-store.ts`: the only file with the secure store (`alerts.ts` used it too); the ended token kept as told; the marker; all but the marker and the versions refused while the phone empties itself.
  - The question from the sign-in, unlock and update screens (`signed-out-work.ts`, `app/_layout.tsx`), and three sentences in `messages/en.json`.
- **Read in the packages' own code, not in the brief:** WatermelonDB leaves its database out of use when a reset throws, so the adapter is put back; it resets with `vacuum`, and in WAL mode the file keeps the old pages until the log is folded in. Tried on a real SQLite file with Node's own library: after the reset the file still held 518 marks of the old rows, after `wal_checkpoint(truncate)` none.
- **Tests:** `empty-phone.test.ts` 29 (a phone filled by its schema and keys; closed at every call it makes, with and without a signal at the next start; a photo, change, signature, draft, pull, push and upload under way; what will not go; a scan that only the known files use each store), `empty-phone-app.test.tsx` 6 (the whole app: unlock, update, sign-in and an open app hear it; a sign-in while the order stands), `native-database.test.ts` 2, `token-store.test.ts` 2 more, `api.test.ts` 1 more. Three expectations of `owed-sign-out.test.ts` changed by the brief's point 5: an answered token stays, marked told.
- **Random days** (`phone-days.ts`): orders, withdrawals, lost answers, a new token store at every start, unsent work and a store that at times will not go; six new promises. They found two faults, mended: the count of a PIN typed as the office signed the locked phone out stayed; an app coming back as its sign-in ended showed its unlock for a moment. The long range, run by lane 1095 on its own later code: seeds 1 to 120,000, in three runs, and the 14 listed seeds in each, all pass. Every old defect was put back, one at a time, and six new ones: each fails at the seed now listed, but the refresh's token left behind, which the store no longer allows in any order; its own case still fails without the session's line.
- **Checks:** this lane's last code was not checked by it; lane 1095 ran them, below.
- **Decided here:** the whole cache folder goes, not the camera's two folders; the look (light or dark) goes too; a change the office has taken and not yet sent back (`sent`) is not counted as lost; a store that cannot be counted is emptied and counted as 0; a Firebase token not dropped yet keeps the phone "not empty"; an answer heard after someone signed in or out is asked again rather than obeyed; the developers hear one fixed sentence, once a run of the app.
- **Not provable on a seat:** Android's own storage and the native reset. **For the pilot's phone,** with a debug build:
  1. **Where things lie:** the store is `shakti-field.db`, with its `-wal` and `-shm`, in the app's own folder (`adb shell run-as <the app's id> pwd`), above `databases` and not in it (`JSIInstaller.java` takes `/databases` out of the path); the photos in `files/photos`; the look in `files/SQLite`; the secure store in `shared_prefs`; the camera's leftovers in `cache`.
  2. **Fill it:** in flight mode, a photo, a change, a check-in, and a form half typed with a word found nowhere else, `Zebrapump`, in it. Note the changes and photos made.
  3. **Find it first:** `adb shell run-as <the app's id> ls -lR .` lists the photo and the store; `adb exec-out run-as <the app's id> cat shakti-field.db shakti-field.db-wal | strings | grep Zebrapump` finds the word, and the same with a village of a job. A search that finds nothing here is wrong, and proves nothing later.
  4. **Give the order, open the app with a signal,** and wait for "The office signed this phone out and had Shakti Field remove everything". The same two commands: no `files/photos`, no such word or village, an empty `cache`, no `shakti.` value in `shared_prefs` but the two versions.
  5. **The office's line** says "Emptied on", with the counts of step 2.
  6. **Closed halfway:** the same with 300 photos put in `files/photos` first, so that the removal lasts, and `adb shell am force-stop <the app's id>` as soon as the sign-in screen says that the app is still removing; opened again it never asks for the PIN, and ends as in 4 and 5. Then once more with the phone in flight mode as the order is given, opened, and put back on the network.
- **For the lead, in phone-keeps' files, not changed here:** `apps/field/src/capture/claim-again.test.ts:472` fails on `9f84a6ae3` alone too; `packages/db/tests/security/unnamed-files.test.ts:88` hangs a customer's document on any account it finds, so in one run it took the CRM fixture's and left it there, and ten later files of the db suite stopped at `tests/fixtures/crm.ts:97`. With those rows removed the ten pass. `several-company-reads.ts` lacked the sweep's three reads after the merge with `main`; the line is added here.
- **For the prep:** `main` has 0474 to 0476 since #489 (feat/vs-print), and `fix/fu-told-whatsapp` numbers after 0473 too, so phone-keeps' and this slice's move again; `app.platform_only_permissions()` and the type checks were compared with 0472 only. `feat/vs-people-hr` draws the staff list anew: *Phones* keeps its tab. The pictures and the `js-budget.json` line that needs `checks-ok` stand as in the report before this.

### 25-12-2026, seat 14 (lane 1095): done

**For the lead**
1. **A merge with `main` would break this without a conflict.** `main` at #494 (`dc077ccf3`, fu-erase-own, not taken in) has a 0477 that adds `erasure_ready` to both notice type checks (`notifications`, `notification_preferences`) and `privacy_request` to the subject check. This slice's `fu_phone_register` writes all three anew without them, and moved after it, as it must be, takes them out again: the notice of an erasure that can be finished would be refused. Write its three lists again with both slices' words, after the renumbering.
2. **Migrations:** `main` has a 0477 and a 0478 of its own, so phone-keeps' two and this slice's four move after them. A trial merge clashes on `en.json`, `screens/notices.ts`, contracts' `notifications.ts`, `schema/notifications.ts`, copy-lint's button keys, `05-database.md`, the data documents, the snapshots and the journal. `notify.ts`, `privacy.ts` (action, query, coverage) and `privacy-dialogs.tsx` were changed on both sides with no mark, and want reading.
3. **The check route's contract** takes null for both counts now; it can never change after the app's first release.
4. **`checks-ok`:** the pull request needs it for the `/hr/phones` line of `js-budget.json`.
5. **What only a real phone can prove** is in lane 965's report above, with its steps: Android's own storage and the native reset.

- **Taken in,** by merge commits: `fix/fu-phone-keeps` at `871c95ed0` (`main` to #491), then its last code, `50296a897` (`main` to #493), and its done report, `c21955be8`. One conflict in the second, `takeBack()` in `engine.ts`: its new form, written through the store's guard. This slice's migrations are 0479 to 0482 now; `pnpm db:generate` finds nothing. The two notice type checks and the subject check hold every value of the latest before them and this slice's own; `app.privacy_incidents_guard()` was last written in 0367, and this slice adds one case to it; `app.platform_only_permissions()` is not redefined here.
- **Faults found and mended.** The tests of 1, 2, 3 and 5 were seen to fail first (the app's on the old files, the office's with the old check put back on the database); those of 4 are three expectations changed with the code, not run before it:
  1. **A phone that could not count said "nothing".** A store that cannot be read is emptied all the same, and was told as 0 and 0, which the office read as "Nothing was waiting to be sent." Both counts are now null, from the app's marker to `mobile_devices` (the check takes both or neither), and the line says "The phone could not count what had not been sent, so work may have gone with it." The route's contract changes with it, which it never can after the first release.
  2. **Work saved while it was being counted went uncounted.** The app now lets nothing more be kept before it counts, and counts after every write that had begun: a change is in the count, or is refused to the person's face.
  3. **A phone lost twice.** The office's late answer to the first "it is empty" could wipe the note of the second, which was then never said. The note is forgotten only for the installation it was about.
  4. **A sentence of a customer's phone number was written over.** `errors.phone_missing` is `main`'s ("This number is no longer on this contact."), and this slice had put its own words there. Its own reason is `field_phone_missing`.
  5. **Work handed over that stands in a draft was not counted.** With phone-keeps' last code a refused claim lives in a draft from when My claims shows it, and a check-in is one until the phone has found its place. Each counts as a change now, once, though the app was closed between the draft and its command; the receipt, the selfie and the signature's picture count as photos. Cases: the phone filled by its schema and with one of each, of two people; the same by the app's own way; a refused claim opened again or given up as the phone counts, which is refused, counted and removed.
- **Said more plainly:** a form that was only begun is in neither count, so the lines of an emptied phone say that it is not counted. "Nothing was waiting to be sent." is now "No change or photo was waiting to be sent."
- **Tidied:** two reads of printed papers in `several-company-reads.ts`, which `fix/fu-phone-keeps` no longer has; the message catalogue in `main`'s order; this file's doubled sections, which were word for word the same, in one each.
- **Read and found right:** a phone empties itself on an order's answer for its own installation, on a sign-in refused for that order, and on its own note of one begun, and on nothing else; an answer that crossed a sign-in or a sign-out is asked again; a told order cannot be taken back, so a late "yes" is still true.
- **`pnpm test:security --continue`,** whole, on a new and empty database (0 tables, no `app_user` before it), on `bbb4fdd70`: db 123 files, 4,009 pass; domain 220 files, 3,799 pass; web 86 files, 1,054 pass, 3 skipped; none failed. Since then only two run files and one test file of the app changed.
- **Unit tests,** none from a cache: contracts 394, ui 275, copy-lint 20, tokens 218, db 249, tally-connector 151 (1 skipped), voice 51, field 812, voice-agent 72, domain 4,552, web 3,741 (1 skipped); none failed.
- **Typecheck** 12 of 12, copy-lint, `format:check`, `pnpm build` and `js-budget` (140 pages, each within its budget) pass. **The whole lint** failed twice on one line of this lane's (a deprecated option in the contract, then a name left unused in a test); both are mended, and it passes on `a531aa834`, with the field app's typecheck and 812 unit tests again.
- **Random days** on the last app code: seeds 1 to 120,000 and the 14 listed, all pass.
- **The documents' link check:** one broken path, in `fu-label-files.md`, not touched here.
- **Journeys,** on another new and empty database, migrated and seeded for them alone, in all three projects, on `28cede405`: `field-phones` first, 43 pass, none skipped; then `privacy`, `admin`, `notifications`, `shell`, `hr`, `help`, `access`, `deferred-menus`, `content-policy`, `teams`, `field-notices`, `sign-ins` and `error-words`, 387 pass, 34 skipped (cases these spec files leave out of a project; none of this slice). None failed or passed on a second try. Pictures were not compared.
- **Pictures, for the prep.** `field-phones`' three were drawn in each project and six of the nine looked at; none is committed. Changed: `team-member-phones` (a second phone, the button, the emptied line with its new words). New: `hr-phones` and `phone-empty-question`. In `team-member-phones` the mask over the list's last sign-ins, behind the sheet, covers parts of the emptied phone's lines. `hr-people` (the tab Phones) and `notification-settings` (the new notice's row) change too, as lane 887 says.
- **Not done:** no baseline is made and no `main` after #493 is taken in.

### 25-12-2026, the lead: seat 3's findings, ruled

**All eleven, in this slice, before it merges;** 1 to 6 each with a test that fails without it.

- **1:** the sentence names the person whom the caller may see; otherwise it says that the phone was last used by somebody of another company and that an Executive can empty it. INCIDENTS §19 says the same and how to tell the phone.
- **2:** both now: §19 says whom to tell and to record it for their company, and the earlier person's line says that the phone was emptied with a colleague's sign-in, by a definer that answers that one fact and no name. No notice to the other company: the giver records it there, as §19 says.
- **6** is `main`'s own and is mended here: a wrong PIN counts in memory when the store refuses it, and the higher of the two counts. Nobody gets more tries than the rule by a full phone.
- **10:** the pilot's steps name the place and first find the typed words, so that a pass means something.

`main` is not taken in: it is about to move a great deal, and the lead does that join with the three notice lists in hand. What seat 2 finds in `fix/fu-phone-keeps` (lane 1014) is mended there by its own lane. Then `report: fu-phone-empty ready`; no further review.

### 25-12-2026, seat 14 (lane 1122): ready, seat 3's eleven findings mended

**For the lead,** first of all as in the report before: `main`'s 0477 (#494) and this slice's `fu_phone_register` both write the two notice type checks and the subject check anew, and no conflict shows it. After the renumbering, its three lists must hold `erasure_ready` and `privacy_request` too. Five migrations of this slice move now, `fu_phone_shared_rls` last.

Migration `fu_phone_shared_rls` (0483 here, after this slice's four): custom SQL alone, no table changed, nothing of `main`'s defined anew. `main` is not taken in, and nothing more of `fix/fu-phone-keeps`.

| # | What was done | What fails without it |
|---|---|---|
| 1 | The refusal names the person to a caller who reads their phones ("… signed in on this phone last. Open the phones of …"), else says that somebody of another company did and that an Executive can empty it for both. `app.phone_last_person()` answers an id or null, never a name, company or time, and nothing at all to a caller who does not read the phone itself. §19 says both, and how to tell the phone | `mobile-devices` and `empty-device` (the check opened to all: 3 cases fail); a journey |
| 2 | The earlier person's line reads **Emptied**, that it went under a colleague's sign-in, and what the phone last said of their work; its buttons are gone. `app.phones_emptied_with_another()` answers the ids of that person's own phones alone. §19: tell both, and the other company's Executive records it by hand | the same; `phone-register`; a journey |
| 3 | The entry says "The office took this back, so what is on the phone stays on it." A reader who does not see the phone's row is told what the entry said before | `phone-register`; a journey |
| 4 | The order answers whether its giver may record it: an Executive has the link at once, and the sentence about the Executives shows to others only | `empty-device`; a journey, with the list's next read lost |
| 5 | Every refusal on the sheet reads the list again | a journey: two people order at once, and one takes back what the phone has heard |
| 6 | A wrong PIN counts in memory first, and the higher of it and the phone's count holds. When the phone refuses the count, it is taken away, so that a PIN with no count tells the next start of the app that nobody knows it: the next wrong PIN is then the last. The right PIN opens on a full phone, which it did not | `session.test.ts` (4); the random days, below |
| 7 | The code screen asks the office while the app was not open yet | `empty-phone-app` |
| 8 | An ended sign-in the phone refused is written again at each look | `empty-phone.test.ts` |
| 9 | The sheet's buttons wrap | a journey, with twice the text |
| 10 | The pilot's steps, in lane 965's report: where each thing lies, the word found before the order, the counts against the office's line, and a removal long enough to stop | |
| 11 | A line in §19 | |

- **The random days** play one phone in eleven full at times, from numbers of their own; the 14 listed seeds play event for event as before this round. A new promise, that nobody is answered more wrong PINs than the rule, is broken by either half of 6 taken out (seeds 13908 and 4074, now listed). In their first long run two seeds broke it with the code whole: the model had counted a PIN typed in the instant the app was closed, which it never answered; it counts the answered ones now.
- **Checks:** on `67ec0bc8b` typecheck 12 of 12, the whole lint, `format:check`, copy-lint, the build and `js-budget` (140 pages) pass; unit tests, none from a cache: field 818, contracts 394, ui 275, copy-lint 20, tokens 218, db 249, tally-connector 151 (1 skipped), voice 51, voice-agent 72, domain 4,552, web 3,742 (1 skipped), none failed. The random days, seeds 1 to 120,000 and the 16 listed, pass on `8a819b03a`, which changed their model; the field app's 818 pass again whole on `ca6ba9cb6`.
- **`pnpm test:security --continue`,** whole, on a new and empty database, on `c06b0bb66`: db 4,011 of 4,012, domain 3,801, web 1,054 passed and 3 skipped. The one failure was `grants.test.ts`, whose list of what the reader may call lacked `app.phones_emptied_with_another()`; the entry is added in `ca6ba9cb6`, where the file's 422 pass on the same database. The run ended with exit code 1 for that one failure, and by the seat's word it is not run again here: that list, a journey's seed and this file are all that changed since, and GitHub runs the whole for the pull request.
- **Journeys,** on another new and empty database, all three projects, pictures not compared. `field-phones`, on `2fbbc2ea7`: 49 pass, 3 fail, the same case in each project, on its second try too. The journey was at fault, not the page: each owner's sheet held two phones of one model, their own and the one they used after a colleague. With a model for each (`a02826e93`), after the journeys' seed again: 52 pass, none on a second try. `privacy`, `admin` and `notifications`, on `2fbbc2ea7`: 83 pass, 2 skipped, none failed. On `a02826e93` the web's typecheck, the lint of `apps/web/e2e`, `packages/db/tests` and `apps/field/src`, and `format:check` pass.
- **Looked at** in light, dark and 400 px, each also with twice the text, with a scratch spec that is not in the tree: the shared phone before and after, both refusals, two people at once, and the entry taken back. No button leaves its card; at 400 px with twice the text **Sign out and empty** stands on four lines inside it. The first passes of the scratch spec failed on its own import and on ids its script had made wrongly, and were run again.
- **Pictures, for the prep:** as in the report before. `team-member-phones`, `hr-phones` and `phone-empty-question` were drawn again and show the same lines, and no picture is made of this round's new sentences. None is committed.
- **A limit, named:** a phone that can neither write nor remove a value in its secure store keeps no count at all; the app then signs out at the first wrong PIN, and if even that cannot be written, nothing in the app can hold it.

### 25-12-2026, 15:35, the lead: seat 3's eleven are mended; now the join

The lead reads the difference of lane 1122 at the join. For seat 14, who mended it:

1. **Take in `origin/join/two`** by one merge commit (it holds `main` with #496, the settings, People rebuilt, visits, HR's people and the assistants). About forty files clash. The ones that need thought:
   - `components/users/phones-sheet.tsx` is gone there: People has a page for each person now. Whatever this slice added to the sheet (the order to empty a phone, what the phone answered, the two people it takes) stands on that page, with its words and its journeys.
   - `result.ts`, `use-command.ts`, `run-command.ts`: join by meaning (`moneyChanged`, `changed`, `attempt` are there already).
   - every list of kinds of notice, of events and of workers holds both sides' lines, and so do both checks in the database.
   - the migrations 0477 and on move behind the last one there; each function, check and key they redefine is compared with `join/two`'s latest version.
2. "On the staff" is `app.on_staff()` / `isOnStaff()`, never `employees.active`. Every command that stands on a page's facts is on a list of `as-read-list.test.ts`.
3. No limit is raised. The whole checks, the suites on a fresh database of your slot, the journeys of the phones and of People.
4. `report: fu-phone-empty joined`. `fix/fu-phone-keeps` (seat 2) comes after it and touches the same app.

### 25-12-2026, seat 14 (lane 1166): the join with `join/two`

- **Taken in:** `origin/join/two` at `ca380416e` by one merge commit, `db2965293`. 81 files were changed on both sides; 40 stood in conflict. `join/two` has moved to `403475ef1` since (fu-field-server) and is not taken in again: it has a migration 0504 of its own, `fu_field_true_words`, so this slice's seven move one further, and it changes `screens/notices.ts` and the field app's `claims.ts`.
- **What both sides changed, read line by line:** the 69 of the 81 that are no migration and not made from one (with a script that lists every line of either side the joined file lacks, and every line one side took out that is still there). Each line it named is accounted for: rewritten by both, moved to the person's page, or in the table below.

**Each thing of the old sheet, and where it is now** (`components/users/person-phones.tsx`, on the person's page in Admin › People for an Executive, and on `/hr/phones/<id>` for whoever holds `field.device.revoke`, a General Manager and a Project Manager among them; the same component)

| On the sheet | Now |
|---|---|
| A person's phones, newest first; model, signed in, last used, synced, waiting, version | the table *Phones with the field app*; those signed out are folded under *Phones signed out*, but one being emptied stays above |
| The badge Signed in | the table it stands in; *To be emptied* and *Emptied* are badges beside the model |
| Sign out, at once | its question, as `join/two` has it |
| Sign out and empty; Empty this phone | buttons of the row; the question of point 4 with its words (`empty-phone-question.tsx`, fetched when first opened) |
| Keep what is on it, while the phone was not told | a button of the row; its refusal stands above the table, since the button goes |
| Asked to empty on; not reached yet; Reached on; Emptied on with its counts, or that it could not count | lines of the row (`EmptyLines`) |
| Finding 1: whom to open, by name, or that it was somebody of another company | the question's refusal; the name comes as `heldBy`, which `result.ts` has for this already |
| Finding 2: emptied under a colleague's sign-in, with what the phone last said | a line of the row, with no buttons |
| Finding 3: the office took it back | the register's entry, unchanged |
| Finding 4: the register's link at once for whoever may write it; the Executives are told, for others | a line of the row, from the order's own answer, before the page is read again. A read that is lost makes the browser load the page anew, and the line then comes from the office |
| Finding 5: after a refusal the page says what is so | `router.refresh()` after every refusal |
| Finding 9: buttons wrap at twice the text | the same classes |

- **People › Phones** is a list drawn on the server now, as the staff list is: its search and *Load more* are in the address, so the way back finds them, and a name opens a page in place of a sheet. The staff list has views of its own in the place of its menu entry's tabs, so *Phones* stands beside them for whoever may open it (`staff-tabs.tsx`), and Phones shows the same tabs to whoever reads the staff list.
- **A press does what the page showed.** `field.device.empty` is on the list ASKS: it sends the sign-in its question was opened on. A phone found meanwhile, whose person signed in on it again, is not emptied unseen: the question says that it changed and asks again. `field.device.empty.withdraw` is on SAFE, since its state refuses it; phone-keeps' two worker commands are on NOBODY.
- **Migrations:** the seven are 0504 to 0510, with later journal times; `db:generate` finds nothing. Of what they define, only `app.privacy_incidents_guard()` was there before, last in 0367, which `join/two` does not touch; every other function, trigger, check and index is new. The two notice type checks and the subject check are written again from 0499 and 0479 with this slice's kind and subject, so `erasure_ready`, `left_can_sign_in`, `visit_time_not_told`, `visit_person_away`, `privacy_request` and `user` stay. `enum-sync.test.ts` compares all three with the contract's lists on the database.
- **"On the staff":** nothing of this slice asks whether somebody works here. Whose phones are read goes by the companies of their roles, as `mobile_devices_read` does, and who is told by the role and `app.notice_recipient_ok()`, as `join/two`'s own notices do; `employees` is read nowhere.
- **Not kept:** the test of `details.person` in `result.test.ts`, since the field went; the name's way is `details.heldBy`, which `join/two` made and the journey of finding 1 reads.

- **`pnpm test:security --continue`,** whole, on a new and empty database (0 tables, no `app_user` before it), on `c5170943b`: **exit code 1.** db 131 files, 4,098 pass; web 90 files, 1,118 pass, 3 skipped; domain 4,858 of 4,890 pass, **32 fail,** in nine files (`agent-refusals` 19, `playbook` 3, `handover`, `knowledge-audio` and `teams-work` 2 each, `playbook-check`, `teams`, `inbox-reads` and `shared-writes` 1 each). **They are `join/two`'s own:** GitHub's CI run 51766556416 of `ca380416e`, the commit taken in, fails the same 32, compared by name with the logs of its two domain jobs, and one more that passes here (`joined-retention`, "when the join was undone and made again"). That run's db and web suites pass, as here. No failure's text names a command, table or function of this slice; `shared-writes.test.ts`, the one of the nine files this slice changes (7 lines), misses `agents.inbox.complete` alone. None is mended here.

- **Every other check,** on `651f79ae6`: typecheck 12 of 12, the whole lint, `format:check`, copy-lint, the build; unit tests, none from a cache: field 818, contracts 403, ui 308, copy-lint 20, tokens 218, db 259, tally-connector 151 (1 skipped), voice 51, voice-agent 72, domain 4,860, web 4,952 (1 skipped), none failed; the random days, seeds 1 to 120,000 and the 16 listed. `js-budget`: 201 pages within their limits. No limit is raised: `/hr/phones` goes from 199 to 191 kB (181.0 measured) and the new `/hr/phones/[id]` has 199 (189.2 measured); the pull request needs `checks-ok` for the two lines.

**What `fix/fu-phone-keeps` will meet** (tried without merging, at `959f15502`)
- **Conflicts:** `job-actions.ts`, `engine.ts` and `test/setup.ts` in `apps/field`.
- **No conflict shows these.** Every write of the store goes through `write()` of the engine (`sync/store-emptied.ts`), never `database.write()`, or it lands in an emptied store: the signature kept with its command, `takenOff()`, and what else the engine writes new. `tidyPhotos()` and `whileKeeping()` work on the photos' folder on their own: a file written or a folder made after an emptying must be refused (`gone()`), as `addPhoto()` and `recordSignature()` are. Its wrapped `database.batch` reads refused rows again: not after `unsafeResetDatabase()`.
- **The count** before an emptying takes photos with no `file_id`: a receipt that stays after the office has it is rightly not counted. A new kind of draft that holds work already handed over goes into `handedOverBefore()`.
- `empty-phone.test.ts` fails on a store used where an emptying does not reach, and on a table, a key or a file it leaves.

### 25-12-2026, 17:37, the lead: read, line by line; one step more

A model of a join, thank you, seat 14: the table of the old sheet, and what will meet `fu-phone-keeps` without a clash. `join/two` has the field server since (`fu_field_true_words` is 0504), Stock too (to 0510). I tried it: five real files clash, three of them in the field app, where your own warning holds. So take `origin/join/two` (`187def5d7` or later) in once more:

1. **`engine.ts`, `claims.ts`:** the field server's way of a claim (`crossed()`, `waitingBehind()`, `nextSeq()`, `claimSeen()`, the sending that waits behind the choice) wins over your own copy of the same; **every write of it goes through `write()`,** and what it writes new counts before an emptying. `refused` stays a standing of its own.
2. `day-hands.test.tsx`: both sides' cases stay, whole.
3. The kinds of notice: the union, in the schema and in **both** checks of your migration's text (the renumbering keeps your old text: compare the lists with the schema after it). `as-read-list.test.ts`: both lines.
4. The migrations move behind 0510. The 32 failures you name are the assistants'; seat 10 has them mended soon.
5. The field app's tests and its random days again, the suites of the phones, the journeys on your fresh database (`fresh-db.sh`, your own slot). `report: fu-phone-empty joined`, and I take it at once: say so also if `join/two` moved again meanwhile, without waiting for it.

### 25-12-2026, seat 14 (lane 1166): `join/two` taken in once more

- **Taken in:** `origin/join/two` at `d49054674` by one merge commit, `42bd920fb` (it holds the field server, Stock and the assistants' mended suites). `join/two` has moved to `d883ece27` since (fu-commas) and is not waited for.
- **The claim's way is the field server's:** `crossed()`, `crossedSending()`, `waitingBehind()`, `nextSeq()`, `claimSeen()`; this slice's own way of sending the office's version on is gone, and its tests pass on the other. `refused` stays a standing of its own. `day-hands.test.tsx` has both sides' cases whole, 21.
- **Every write of it goes through `write()`.** `claim-emptying.test.ts` (new, 12 cases) plays six moments of a claim and empties the phone before each write the app then makes, whichever it is: nothing reaches the store afterwards, and until then every command counts, the new sending behind a choice among them. Each of the four places was seen to fail when it goes round `write()`: the claim a pull finds changed; the office's answer to a change or a sending; a new command with its place in the order; the choice with the sending behind it. One more case holds that the engine has no `database.write(` of its own, so a later join cannot bring one back unseen.
- **The random orders of a claim** (`claim-random.test.ts`) have a new step: the website changes the claim between a pull and its push. They hold that no spend is lost or sent unseen. They do not hold that a sending goes on after a choice; the field server's cases do, seen to fail with each of the two lines taken out.
- **The kinds of notice:** the union in the schema and in both checks of `0515_fu_phone_register`; compared with the schema and the contract's list, no difference, and against 0504 the only one is `phone_being_emptied`. `as-read-list.test.ts` has both lines.
- **Migrations:** the seven are 0511 to 0517, `db:generate` finds nothing, and no function is defined on both sides.
- **The look at the new pages,** before this step, in light, dark and at 400 px, each also with twice the text (60 pictures): Admin › People › a person as an Executive; `/hr/phones` and `/hr/phones/<id>` as an Executive, a General Manager and a Project Manager; the question on each. Two faults, mended: on a computer the row's buttons were squeezed to one word a line; a date in a sentence broke at its hyphens (`keepDates()`, also in the question). Two that are not this slice's, open: at 400 px with twice the text, the search box of every list with `ListFilters` runs past the page (`w-52`), and the shell's bell with its count makes the page 4 px too wide.

**Runs of the journeys before this step** (`b10378768`, a new database, three projects, pictures not compared)
- settings-people, person-leaves, hr, admin, privacy, notifications, shell and sign-ins: 343 passed, 33 skipped, none failed. So none of GitHub's failures in these files, by name, showed here.
- field-phones: 43 passed, **9 failed,** three cases in each project, all three the spec's own steps from before the pages: one asked for the old sheet's dialog; one read "Signed out from the website" where several phones say so now; one lost the page's read, which makes the browser load the page anew, where it now makes the read late.
- field-phones again on `a5db22b1e`: 51 passed, **1 failed** (dark, twice): it measured the row at twice the text in the moment the table becomes a list. It waits for the row now; not run since.

**Checks after this step**
- On `2569ae7c9`: typecheck 12 of 12, `format:check` and copy-lint pass; the whole lint found one empty function in `field-phones.spec.ts`, mended, and the folder passes.
- On `3e2b946ac`: the build; `js-budget`, 201 pages within their limits (`/hr/phones` 181.0 of 191, `/hr/phones/[id]` 188.8 of 199). Unit tests, none from a cache: field 838, contracts 405, ui 309, copy-lint 20, tokens 218, db 259, tally-connector 151 (1 skipped), voice-agent 72, web 5,154 (1 skipped); voice 50 of 51, where a test of Sarvam's time limit failed beside the others and its file passes alone; domain 4,862 of 4,863, where the as-read list lacked `knowledge.playbook.resolve_conflict`, a line I had dropped in the merge. With it back (`c8c806a30`) domain's 4,863 pass.
- The random orders of a claim, 1 to 20,000, and the random days, 1 to 120,000 and the 16 listed, pass.
- **Not run yet:** `pnpm test:security` and every journey after this step. Both need a new database.

### 25-12-2026, 19:27, the lead: the last join, taken over by seat 9

Seat 14 stands still at its account's limit; its journeys and suites were running and nothing of them is known. **Seat 14: if you come back, leave this branch to seat 9.** Take `origin/join/two` (`73d882774` or later) in by one merge commit; I tried it, seven real files clash:

1. **The register of incidents was drawn anew** (`feat/vs-settings-systems`: `privacy-incidents-screen.tsx`, `RecordIncident`, `usePrivacyDialogs()`, `CompanyTabs`). The entry for a lost phone (`lost`, `getIncidentPhone`, the companies it still waits in, the way there from the phone's row and back) gets its place in the new look: the button of the page and the dialog know of the phone, and the page says of which phone it is. Nothing of the ten rules of the first review of this slice may be lost.
2. `client-namespaces.ts`: `PAGE_WORDS` and `PageMessages` are gone. A page with words of its own has a scope and a `layout.tsx` (as `/leads/board` has): `/hr/phones/[id]` likewise, or its words by their part.
3. `draft-kinds.ts` of the field app: the comma's rule of `join/two` stays (an unclear comma is asked for again), with an answer the person emptied as null; `numberOf()` of this branch goes.
4. `as-read-list.test.ts`, the copy lint's names and `mobile-auth.test.ts`: both sides.
5. The migrations move behind 0513; the kinds of notice in the text of your moved migration are compared with the schema, in both checks. `fix/fu-sign-in-closes` is in: a sign-in that closes by itself signs the phones out, and an order to empty one stands all the same.
6. The field app's tests with its random days, the suites on a fresh database of your slot, the journeys of the phones, People, HR and the privacy register. `report: fu-phone-empty joined`. No limit is raised. `fix/fu-phone-keeps` (seat 2) and `fix/fu-hold-stops` wait for this one.

### 25-12-2026, seat 9 (lane 1195): the last join

- **Taken in:** `origin/join/two` at `ae6dfae50` by one merge commit, `dda4ab6e7`, and once more at `36084b790` (every screen area and the menu panels).

| Clash | How it is settled |
|---|---|
| The register of incidents | `join/two`'s look. **Record incident** knows of the lost phone for as long as the page is open for it, and its dialog opens by itself; a band (`lost-phone-band.tsx`) says whose phone it is, its model and the companies whose registers do not hold it yet, and leads back to that person's phones. The entry's page has the phone's step among its facts, "The office took this back" with it, and a link to the phones for who may open them (`phone.personId`, null to a reader who does not see the phone) |
| `client-namespaces.ts` | `/hr/phones/[id]` has a scope and a `layout.tsx` of its own with `users.phones`; the layout of `/hr` is `join/two`'s |
| `draft-kinds.ts` | the comma's rule of `join/two`, an answer the person emptied as null; `numberOf()` is gone. Two cases of `answers.test.ts` follow the comma's rule: 402,5 is asked for again |
| `en.json` | joined key by key: every change of either side is in it, by a script that compares both with the base |
| `as-read-list.test.ts`, the copy lint's names, `mobile-auth.test.ts` | both sides |
| Migrations | 0514 to 0520, journal times after 0513; `db:generate` finds nothing. The kinds of notice in both checks and the subjects are 0504's and 0479's with this slice's one each. `app.privacy_incidents_guard()` was last written in 0367; nothing else is defined on both sides |

- **The second merge** (every screen area and the menu panels):

| Clash | How it is settled |
|---|---|
| The notice centre was drawn anew (`notice-row.tsx`, `notice-kinds.ts`, `NOTICE_REACH`) | the notice of a lost phone has its line, its drawing, its group in the settings ("company") and its reach, whoever holds `privacy.write`; the suite that holds the table against the definers asks `app.notice_emptied_phone_people()` too |
| `palette-words.ts`, `grants.test.ts`, `as-read-list.test.ts`, the copy lint's names, `05-database.md` | both sides |
| `en.json` | by key; `home.hint` is gone on `join/two`, and this slice's `hrPhones` in it goes too |
| Migrations | 0526 to 0532, behind 0525; compared again: the three checks hold every value of the latest before them, and nothing else but `app.privacy_incidents_guard()` (0367) is defined on both sides |

**The rules of the first review, against the code after both merges**

| # | What must hold | Where it stands now | What holds it |
|---|---|---|---|
| 1 | the refusal names the person, or says another company and an Executive | `assertLastPerson()`, `app.phone_last_person()` | `empty-device`, `mobile-devices`; the journey "is told whose phones to open" |
| 2 | the earlier person's line says that the phone went with a colleague's, and names nobody | `app.phones_emptied_with_another()`, `person-phones.tsx` | `mobile-devices`, `phone-register`; the same journey |
| 3 | the entry says that the office took the order back | `LostPhoneState` in `privacy-incident-screen.tsx` | `phone-register`, `lost-phone.test.tsx`; the journey "is offered the register at once" |
| 4 | who may record has the link at once, others read that the Executives are told | `mayRecord`, `person-phones.tsx` | `empty-device`; the same journey |
| 5 | after a refusal the page says what is so | `refused()` in `person-phones.tsx` | the journey of two people at once |
| 6 | a wrong PIN counts on a full phone | `session.ts`, unchanged by the merges | `session.test.ts`; the random days |
| 7 | the code screen asks the office | `app/_layout.tsx`, unchanged | `empty-phone-app.test.tsx` |
| 8 | an ended sign-in the phone refused is written again | `session.ts`, unchanged | `empty-phone.test.ts` |
| 9 | the buttons wrap at twice the text | `WRAPS` in `person-phones.tsx` | the journey with twice the text |
| 10, 11 | the pilot's steps; the line of a phone lost twice | lane 965's report; INCIDENTS §19 | |
| Held | nothing empties a phone without a standing order for its own installation; one emptied leaves nothing; no sign-in while an order stands | `mobile-routes.ts`, `empty-phone.ts`, `store-emptied.ts`: no line changed by the merges | `mobile-auth.test.ts` (the check, a sign-in, two things at once), `empty-phone.test.ts`, `claim-emptying.test.ts`, the random days |
| Held | an entry is made once a phone and company, by who keeps the register alone, and misses no word of the phone | `app.privacy_incidents_phone()`, `app.mobile_devices_emptied_incidents()` | `phone-register.test.ts` |
| Held | a reader without the right sees no phone, no order and no way to them | the page reads the phone for `privacy.write` alone; `personId` is null | `page.test.tsx`, `lost-phone.test.tsx`, each seen red with its line taken out |

- **Clashes git does not show:** a script lists every line of either side the joined files lack, and every line one side took out that is still there; each is in the tables above.
- **A sign-in the night closes:** `mobile-auth.test.ts` has a case on real Postgres: ordered before the night, ordered after it, and never ordered. Not run yet.
- **Tests added:** `lost-phone.test.tsx` (9), `incidents/page.test.tsx` (7); `field-phones.spec.ts` follows the band and both ways back.
- **Checks after both merges,** on `457b97f35` and `d13bce72e`: typecheck (11 of 12 in one run, `web` again after a stand-in was mended), the whole lint, `format:check`, copy-lint, the build; `db:generate`, `db:docs` and `machines:docs` find nothing. Unit tests: field 855, contracts 410, ui 313, copy-lint 20, tokens 218, db 259, tally-connector 151 (1 skipped), voice 51, voice-agent 72, domain 4,945, none failed; web 6,690 of 6,695 with 1 skipped and 4 failed, all four run again and passing on `d13bce72e`: two were this slice's to settle (the menu's name Staff did not find Phones for a Project Manager; a stand-in notice had no `phone`), two are Calling's own tests of a late number (`workspaces.test.tsx`, not touched here), red once in the whole run and not in the smaller one of 708. The random orders of a claim, 1 to 20,000, and the random days, 1 to 120,000 and the 16 listed, pass on `47f3da638`; nothing of the field app has changed since.
- **`js-budget`:** seven pages are over their limit, each by what `join/two` alone measures at that commit (`fu-web-types.md`: `/leads/new` 189.0, `/targets` 189.7, `/settings/notifications` 188.0 and the rest), and `join/two` has mended them since (`eaeebb1a2`, `3bd0d6d36`, `620bfcfc3`). `/hr/phones` and `/hr/phones/[id]` are within theirs. No limit is raised.
- **Seen red** with its line taken out, each of six: the entry that opens by itself, the dialog that knows of the phone, the way to an entry that is there, the phone read for who may write alone, the link for who may open phones alone, the order taken back.

**Where it stands**
- **Done:** both merges, the register, the notice centre, the words, the migrations' comparison, the rules, the field app's runs (after the first merge).
- **Not done:** the suites on real Postgres (running on a database of their own, 54334); the journeys; the pictures.
- **Failed last:** nothing.
- **Next step:** read the suite's result (`pnpm test:security` on an empty database), then an empty one for the journeys: `field-phones`, `privacy`, `settings-people`, `person-leaves`, `hr`, `notifications`, `shell-panels`.
- **Not on GitHub:** nothing. The database 54331 is empty.

## Review
### 25-12-2026, seat 3 (lane 906), of `a44aed228`

**Verdict: may merge after named fixes.** No path was found that empties a phone without a standing order for its own installation, none that leaves something behind once the phone has said that it is empty, and none by which somebody without the right gives an order. Nothing found is critical or high. **Before it merges:** findings 1 to 5 (small, in this slice's own files) and the three notice lists below. Findings 6 to 11 may follow.

**The merge itself.** The builder's warning is right and whole for the database: compared text by text with `main` at `f89d5d880` (#492, no new migration since #494), the three notice checks are the only definitions both sides write. Taken as they stand, `erasure_ready` (twice) and `privacy_request` would go out again. `app.privacy_incidents_guard()` was last written in 0367 on `main` and here keeps every line of it. #492 adds conflicts the report does not name: `nav.ts`, `client-namespaces.ts`, `palette-words.ts`, `phase4.md` and `packages/db/src/testing/phase5.ts`.

#### Findings, worst first
"Tried" was reproduced; "read" was followed in the code only.

| # | Severity | Where | What is wrong, and when | How sure | Smallest fix |
|---|---|---|---|---|---|
| 1 | medium | `apps/web/messages/en.json` `phone_used_by_another`; `empty-device.ts:103` | **A lost phone a colleague used last cannot be emptied by who holds the button, and nobody is told why.** The General Manager is told to "open that person's phones", but not whose. When the colleague works in another company, they are not on the manager's list and the order on their row is refused as missing. An Executive reads the same sentence, with no name either. INCIDENTS §19 says the same. The phone stays full while people search | tried | name the person when the caller may see them; otherwise say that they work in another company and that an Executive can do it. At the least, the sentence and §19 say to ask an Executive, and how to tell the phone (same model, later sign-in) |
| 2 | medium | `queries/field/devices.ts`, `phones-sheet.tsx`, INCIDENTS §19 | **The colleague whose work goes with it is told nothing, nor is their company.** Two people used one phone, of companies 1 and 2; the order on the later one empties it for both. The earlier one's line still says "Waiting on the phone: 3 changes, 2 photos" and offers "Empty this phone", refused as finding 1. No notice goes to company 2, and the register's form offers only the companies of the person ordered | tried | now: §19 says to tell everybody who used the phone, and to record it for their company by hand. Later: the line says that the phone was emptied with a colleague's (it needs a definer, since `app_user` cannot read the installation) |
| 3 | medium | `privacy-incidents-screen.tsx:337`, `queries/privacy/privacy.ts:345` | **The register keeps a step open that nobody waits for.** Order, entry, then "Keep what is on it": the entry says "Empty the lost phone: The phone has not said that it is empty yet. Waiting" for good | tried | answer whether the order still stands, and say "The office took this back" when it does not |
| 4 | low | `phones-sheet.tsx:206-215` | **An Executive reads that the Executives are told, when nobody is.** After their own order the sheet shows that sentence until it is read again; when that read is lost it stays, and the register's link is missing | tried in the browser | take `mayRecord` from the person's own rights instead of `false`, and show the sentence only without it |
| 5 | low | `phones-sheet.tsx:149,186`, `EmptyQuestion` | **After a refusal the sheet goes on saying what is no longer so.** Two people order: the second is told "already been asked", and the line still says "Signed in" with both buttons. "Keep what is on it" pressed late: "The phone has not been reached yet" and "The phone has been reached" stand on one card, with the button | tried in the browser | read the list again after a refusal, as after a success |
| 6 | medium, **`main`'s own** | `apps/field/src/auth/session.ts:896` | **A wrong PIN is counted only when the phone's store takes the count.** When the write is refused the call throws, and that try and those after it are not counted. `main` has the same lines | tried here, read on `main` | keep the count in memory as well, and sign out by the higher of the two |
| 7 | low | `apps/field/app/_layout.tsx:125` | **The code screen never asks the office when it comes before the app was first open** (Executive, General Manager, Accounts, after the right PIN). An order is not heard until the code is typed or the app locks after five minutes away. Over an open app the sync still hears it | both tried | `useOfficeCheck()` there while `opened` is null |
| 8 | low | `session.ts:301` | **A phone whose store refused the ended sign-in, then closed, never asks again.** Nothing is left to ask with; it hears only at the next sign-in. The office's line, "not been reached yet", stays true | tried | try the write again at each look while the app is open: signing out makes room |
| 9 | low | `phones-sheet.tsx`, the kit's `Button` | At 400 px with twice the text, **Sign out and empty** runs out of its card and is cut by the sheet's edge. The question and the register's form hold | tried in the browser | let these buttons wrap |
| 10 | low | the pilot's steps in lane 965's report | **As written they could pass on a phone that is not empty.** The store does not lie in `databases` but in the app's own folder above it (`JSIInstaller.java:18`), and a search that finds nothing proves nothing unless it found the words before. The stop "while the screen says it is still removing" lasts a moment with a signal | read | name the place; search for the typed words before the order too; hold the removal up for the force-stop with many photos; end with the office's line "Emptied on" and its counts against what was made |
| 11 | low | `session.ts:401` | Ordered again before the office heard the first "it is empty", the phone's one note is of the second, and the first line stays "It has not said that it is done" | read | none needed; a line in §19 |

#### The moments
What the phone holds, what it shows, what the office reads. T: tried now; S: the slice's own case, which passed here; R: read.

| Moment | On the phone | It shows | The office's page | |
|---|---|---|---|---|
| Lost, locked, with a signal, no order | everything | the PIN | Signed in, last used | S |
| Ordered, lying closed | everything | nothing | To be emptied, "not been reached yet"; the Executives have one notice each when the giver keeps no register | T |
| A week without a signal | everything | the PIN | the same; no phone empties itself | S |
| Opened by the finder, no PIN, signal | nothing within moments | "The office signed this phone out and had Shakti Field remove everything…" | Reached on, then Emptied on, with the counts | S |
| Five wrong PINs | unsent work, then nothing at the next answer | the sign-in screen | the same | S, but finding 6 |
| Open in the thief's hand as the order comes | nothing after its next call, five minutes at most with a signal; without one it goes on working | the sign-in screen | the same | S |
| On the code screen | everything (finding 7) | the code | not reached yet | T |
| Order taken back before it was told | unsent work, for the same person | the sign-in screen | Signed out; the register's step stays open (finding 3) | T |
| Taken back as it is told | one wins: told and refused, or taken back and never heard | | what won | T |
| Told, not yet empty; app closed at any step | what was not removed yet, under a note; it never opens | "The app is still removing it." | "Reached on. It has not said that it is done." | S |
| Store full, or its reset throwing | the rest is tried all the same; nobody signs in | the same | the same; the developers hear one fixed sentence | S, T |
| Clock wrong by years, either way | empties the same | | | T |
| Old app version | empties the same | the update screen, then sign-in | | S |
| Owner signs in before the order | their work, sent | | the order finds a signed-in phone, and signs it out | S |
| Owner, or a colleague of any company, signs in during it | emptied first, then signed in as a new phone; no code spent | | the old line, and a new one | S; R for another company |
| Lost a second time | as the first | | a new line, a new order, a new notice | S; T for the notice |
| Its person suspended meanwhile, or at the same moment | as any | | the order stands, the notice goes out, the register takes it | T |
| Its person moved to another company before the notice went | as any | | no notice; an Executive can still see and record it, for the new company alone | T |
| Shared by two people | goes for both | | findings 1 and 2 | T |

#### Who may do and see what
- **Order and take back:** Executive, General Manager and Project Manager, for people of a company in the request; an Executive viewing every company, for anyone. Refused: every other role, a person on their own phone, a holder of `admin.users.write` alone, agents, the workers. Told, emptied, the counts, the installation and the token cannot be written by `app_user`, nor the last two read.
- **People › Phones:** field engineer, HR, tele-caller and store manager get "We couldn't find this screen". A Project Manager gets Phones and nothing of Team members, roles, Privacy or its incidents. The read answers names, companies of the request, counts and the last use.
- **The notice:** once an Executive and order, also for an Executive of two companies with a person of both, with both events delivered twice at once; none for an order taken back; again for a new one.
- **The register:** once a phone and company; the link and "emptied on" cannot be written by hand.

#### What was tried and held
- **At once, on real Postgres:** 60 rounds of orders, withdrawals, questions, refreshes, sign-outs and sign-ins by the same and by another person at random moments: no phone ended signed in with an order standing, and none that was told lost its order. Three orders at once, ten times: one stands, one audit row. "It is empty" five times at once, fifteen times: one record. An order beside a suspension, ten times.
- **Work lost by mistake:** no answer but the order's removed anything: a refusal of any kind, `phone_to_empty` said to the question, another token, another installation, an order taken back.
- **The new route:** a form body is refused with 415, caps and body limit hold; a known, an unknown and another phone's token are answered alike and in the same time (2 ms). It needs a refresh token in a JSON body, so a page of another site has nothing to send. The contract is sound to freeze: both counts may be null, `ended: false` promises nothing, and no answer names anybody.
- **The sentences:** none promises a phone was reached before it asked. What the finder reads tells them that the office knows, and nothing that opens the app; removing the app, which one sentence advises, removes the data too.
- **Tests that guard:** the look-up without its installation, writes let through while emptying (7 cases failed), and the guard without its rule on who may order (2 failed) were each seen; every file and the function were put back. For the first, 30 cases and more of the file failed, so that one is held widely rather than by a case of its own.
- **Run here:** build; the field app's `src/auth` and `src/sync` (199), `empty-device` and `phone-register` (19), `mobile-auth` (79).

#### Scores (the checklist of `visual-build.md`)
People › Phones 9.5; the question 9.5; the register's form 9; the phones sheet 8 (findings 4, 5 and 9); the app's sentences 9. Looked at in light, dark and 400 px, and with twice the text; by keyboard the question opens on "Keep it as it is" and Tab reaches the serious button.

#### Not checked
- A real phone: Android's storage, the native reset, Firebase.
- The full suites, the long random days, the slice's own journeys and the pictures' baselines: the builder's runs stand. The db suite does not start on a database the journeys have seeded, so its files were run here only with the guard's fault in place, before the seed.
- The register's form on a phone, and axe: the slice's journeys do both.
- `fix/fu-phone-keeps` for itself, and nothing merged with `main`: only a dry trial of the conflicts.

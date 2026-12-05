# F5 Uploads, push, navigation and the version gate (Phase 4, wave 4)

| | |
|---|---|
| Branch | `feat/f5-uploads-push` on GitHub, from `main` `31e56c06` (the brief only); the build lane first takes `main` in by a merge commit once F3 (and with it F4, J6 and D2) and J9 have merged |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the field app's uploads and their resume, a new outside service (FCM) behind an adapter, phones as push targets, a production start-up check |
| Usage | brief drafted 01-12-2026 by a brief lane in the lead's cloud VM (worktree `f5-uploads-push`, Postgres 54332), Opus 5.5 at high; built 04-12-2026 by a build lane in the lead's cloud VM (worktree `f5-uploads-push`, Postgres 54380), Opus 5.5 at high from start to end |
| State | built 04-12-2026 (Report below); the lead's review next |
| Next step | the build lane opens once F3 and J9 have merged and the cap allows; the builder takes main in by a merge commit first; point 10's production keys go on the owner's list |

## Brief
Build [phase4 §9.2](../../03-roadmap-appendix/phase4.md#92-f5-uploads-push-navigation-and-the-version-gate) with question 7 (a) (ADR 0012) and question 12 (a) (the approved package list). Read BLUEPRINT §8.7 (background S3 uploads with on-device compression, FCM push, maps navigation, the minimum-version gate), §8.11 (notifications) and §10 (FCM: device tokens, revoked on logout); PRD FLD-03 and RPT-04; ADR 0012; ARCHITECTURE §10; API §3.1 and §3.2a; SECURITY §2 and §5; the Phase 1 design's §8.1 (the notification centre, preferences and quiet hours). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands).

**What this slice needs before it starts.** The design lists F3 only. The build lane waits for:
- **F3** (`feat/f3-field-jobs`; its brief was drafted on 01-12-2026 at `bcdc80e9` and is not yet the lead's): the job and Today screens, the store's schema version 3, every field photo purpose going through F4's pipeline, the photos' place and time on `files` (its point 4), the visit's engineer put on the project at confirm (its point 1), and the place it leaves on the job screen for F5's Directions button (its point 3). F3 itself waits for F4, J6 and D2, so they are on `main` before F5 starts:
  - **F4** (`feat/f4-attendance-expenses`): the phone's photo pipeline this slice turns into background uploads (`addPhoto()`, the `photos` table with `upload_file_id`, `sent`, `complete_key` and `file_id`; a command held in the outbox until its photos have office ids), and the mobile bearer on `/files/presign` and `/complete`.
  - **J6** (`feat/j6-qc-costs`): `projects.qc.rejected`, the source of one notice kind (point 6).
  - **D2** (`feat/d2-dispatch`): `inventory.dispatch.departed`, the source of another (point 6).
- **J9** (`feat/j9-visit-booking`): `projects.visit.booked`, emitted when a person confirms a visit or moves a confirmed one, the source of the visit notice (point 6). J9 is ahead of F3 in the queue.

**What this brief assumes of F3,** since F3's brief is a draft: the points named above stand as drafted. If the lead changes any of them, the matching point here changes with it: point 3 (who copies photos out of the camera's cache), point 5 (the photo state line on F3's screens), point 8 (the Directions place) and point 9 (the store's version).

Points the design leaves open, settled here:

1. **No new package from the builder.** Everything below uses what `apps/field` and `web` already declare: `expo-image-manipulator`, `expo-notifications` and `expo-linking` are in `apps/field/package.json` since F1, and `jose` and `fetch` serve the FCM adapter on the server. The only addition is `expo-file-system` (point 3), which the lead adds. Not added (lead to confirm):
   - `expo-background-task` and `expo-task-manager`: they are not on question 12's list, so nothing runs while the app is closed (point 4);
   - Expo's push service: it would put a third party between the BOS and Google and needs the Expo account of the final phase;
   - **`@sentry/react-native`:** it is in the app's manifest since F1, but it still waits for the owner's yes (STATUS). F5 adds no Sentry call, breadcrumb or setting. G4's alert for uploads waiting over 24 hours is server-side.

2. **Compression on the phone (`expo-image-manipulator`):**
   - Each photo is compressed as it is taken, before it is kept: JPEG, the longest edge at most 1,600 pixels, quality 0.7. These are named constants in `apps/field/src/uploads/compress.ts`. They are technical values, not client data (lead to confirm the numbers).
   - The size and SHA-256 that `/files/presign` declares are those of the compressed bytes.
   - No EXIF is carried. The place and time stay on the photo's row and on F3's file columns.
   - A signature (PNG) is not compressed again.
   - The server's upload limits stay as F4 set them (lead to confirm): the web's uploaders share the purposes, and a compressed photo is far under them.

3. **The phone's copy of each photo (`expo-file-system`, the owner's yes of 01-12-2026):**
   - **If F3 took its point 4's recommendation,** F5 keeps F3's copy-and-delete as it is.
   - **Otherwise** the lead adds `expo-file-system` at the SDK's version (`58.0.15`, already in the tree under `expo`) to `apps/field/package.json` on this branch before the build lane opens, as a commit of its own. F5 then:
     - writes the compressed photo into the app's document folder (`photos/<photo id>.jpg`);
     - deletes the camera's cache copy;
     - deletes its own copy once `complete` has answered and the photo has its office file id.
   - Either way, the STATUS follow-up "`expo-file-system` … after F4" closes with this slice or F3.
   - A photo that cannot be written (the phone is full) is not kept. The screen says so plainly, and no command is queued.

4. **Background uploads:**
   - **An uploader beside the sync engine.** F4's push round uploads a command's photos itself, in the foreground. F5 moves that into an uploader of its own (`apps/field/src/uploads/`). The push round only holds a command until each of its photos has a file id (F4's rule, unchanged) and never waits on an upload. The uploader drives the same three steps F4 wrote (`presign`, `send`, `complete`); it does not fork them.
   - **When it runs:**
     - as soon as a photo is kept;
     - when the session is ready after a start or an unlock;
     - when the app comes back to the screen;
     - every 30 seconds while photos wait, as F2's loop does, since the app has no network listener.

     After a failure it backs off from 30 seconds, doubling to 5 minutes, as F2 does.
   - **Order:** one upload at a time, the signed-in person's photos only (the row's `owner`), oldest first, so a command's photo is never starved by later ones. When a photo lands, the uploader nudges a sync so its waiting command goes.
   - **The bytes:** they go from the file on disk through `File#createUploadTask` (`expo-file-system`, binary). They are never read whole into JavaScript, as F4's `fetch(uri)` does today. The PUT carries exactly the headers the presign answered, and never the bearer or the app's own headers. Progress is shown (point 5).
   - **Resume after a restart:** the queue is the `photos` table, so it survives the app being closed or killed. F5 adds the columns it needs in the store's next version (point 9): the presign's `expiresAt`, the number of tries, the next try's time and the last reason.
     - An interrupted PUT starts again from the first byte. A pre-signed PUT has no partial resume.
     - A URL past its `expiresAt`, or one the store refuses (403), is presigned again. That makes a new file id; the old pending file is refused by the files sweep after a day (`sweep-uploads.ts`).
     - Bytes sent but `complete`'s answer lost: `complete` again with the photo's own key (F4's rule).
     - `complete` refused because the sweep refused the file (the phone was away more than a day between the PUT and `complete`): start again with a new presign.
     - No command is ever sent naming a file that did not complete.
     - A photo gone from the phone keeps F4's rule: its command goes to Changes to check (`photo_missing`).
   - **What "background" means on Android (lead to confirm):** an upload continues while the app is open or in the background and Android keeps it running. After the app is closed or killed, the queue resumes at the next open, once the person has unlocked.
     - The lock after 5 minutes in the background (F1) lets an upload already in flight finish. The next step waits for the unlock.
     - If the owner's phone check shows photos waiting too long, the lead asks the owner about `expo-background-task` (point 1).
   - **Networks:** any network, mobile data included. Engineers work in villages on mobile data. There is no Wi-Fi-only setting (lead to confirm).

5. **"Pending until its file lands" on the phone:**
   - One shared component, `apps/field/src/uploads/photo-state.tsx`, says each photo's state in words: waiting to send, sending (with how much is sent), or sent.
   - It goes beside every photo F3's and F4's screens show, one line each.
   - Settings, beside F2's sent-and-waiting panel, shows the photos waiting, the oldest one's age, and Send now. Send now starts the uploader at once.
   - The web never shows a record without its file, because the command waits for its photo (F4).

6. **Push on the server:**
   - **The new notice kinds** in `NOTICE_TYPES` (lead to confirm the list). Each is one per person and reason (its `dedupe_key`), subject `project`, with ids only in the payload:

     | Kind | From | To | Dedupe |
     |---|---|---|---|
     | `visit_assigned` | J9's `projects.visit.booked` | the visit's engineer, or each member of its crew | the visit and its start time |
     | `visit_cancelled` | a new event `projects.visit.cancelled`, emitted by J5's `projects.slot.cancel` for a confirmed visit (ids only) | the same people | the visit |
     | `qc_rejected` | J6's `projects.qc.rejected` (its `subscribed` becomes true) | the person who submitted the inspection, while they are on the project | the inspection |
     | `material_dispatched` | D2's `inventory.dispatch.departed`, for a delivery whose order has a project | the people on the project (`project_assignments`) | the dispatch |

     A visit moved from one engineer to another tells only the new one. The earlier engineer's phone drops the visit at its next pull (F3's `schedule_slots`). Telling them as well needs who was on the visit before, which J9's event does not carry. That is left as a follow-up (lead to confirm).
   - **Registration:**
     - `NOTICE_EVENT_TYPES` and `NotifyEventInput`;
     - the worker registry. `projects.visit.booked` already runs J9's message handler, so the notice joins it as `sales.order.cancelled` combines two handlers;
     - the people-finding definers beside `app.notice_lead()` and the others, each behind `app.require_notice_sender()`;
     - the catalogue's `notifications.*`, `pushAlerts.*` and settings labels;
     - `noticeHref()` (the project page);
     - `enum-sync`.
   - **The two type checks:** `notifications_type_check` and `notification_preferences_type_check` are rebuilt from `main`'s latest list, D2's e-way bill kinds included. Check them again at every take of `main`.
   - **Phones as targets** (lead to confirm: new definers, not a redefinition of 0119's):
     - `app.notice_phone_targets(p_entity, p_users)` answers each recipient's live phones with a push token: not revoked, refresh token not expired.
     - `app.forget_phone_push_tokens(p_entity, p_tokens)` clears a token FCM says is gone.
     - Both are security definers callable only by the notify sender. `app_user` still reads no `push_token` column.
     - `PushTargetDto` becomes a union: a browser as today, or a phone with its token.
   - **Which kinds reach a phone (lead to confirm):** only the four kinds above, which the app can open. Every other kind stays on the browsers alone, as today.
   - **Preferences and quiet hours:** one `push` switch per kind covers browsers and phones, and the person's quiet hours hold both. `pushPlan()` counts phones with browsers. A push in quiet hours is held and never sent later, as now. Settings › Notifications gains one sentence saying the Shakti Field app follows the same choices.
   - **The FCM adapter** (`apps/web/src/notifications/fcm.ts`), a `PhoneSender` port beside `PushSender`:
     - **The call:** FCM's HTTP v1 API with a service account. The OAuth assertion is signed with `jose`, and the access token is kept in memory until shortly before it ends. `fetch` has a 5-second time limit and reaches only `https://oauth2.googleapis.com/token` and `https://fcm.googleapis.com/v1/projects/<id>/messages:send`.
     - **The message:** the kind's `pushAlerts` title and body, the Android channel `work`, and `data` with the notice id, its kind, the project id and the recipient's user id. It carries no name, number or place.
     - **The answers:** `ok`; `gone` (404 or `UNREGISTERED`, or `INVALID_ARGUMENT` naming the token), after which the token is forgotten; or `failed`.
     - **Off without its settings:** with no `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` (all three or none; lead to confirm three variables over one JSON), a phone push is recorded `none`. That is the state until the final phase's Firebase project (design §14).
   - **The phone's token:**
     - It arrives at sign-in today (`MobileDevice.pushToken`, F1). F5 adds `POST /api/v1/auth/mobile/push-token` (bearer, `{ pushToken: string | null }`), because Firebase changes a token over time (lead to confirm the route over a field on `/refresh`).
     - The route runs the version gate first, as every mobile route does. It is capped per phone, written by `auth_service` as F1's sign-in writes, and never logged (`pushToken` is already scrubbed).
     - Every sign-out clears the token: the app's revoke, the web's `field.device.revoke`, a reused refresh token, and each of F1's account reasons. On `main` today only the sign-in writes `push_token` (`apps/web/src/auth/mobile-devices.ts`) and nothing clears it, so F5 adds the clearing to each of those paths (BLUEPRINT §10: revoked on logout). The phone targets' definer also ignores a revoked row, so the clearing is a second guard.
     - API §3.1 gains the route's row; SECURITY §2 and §5 say what FCM receives.
   - **Settings:** `FCM_*` go in `turbo.json`'s lists for `web` (strict env mode), `.env.example` (empty, with a note), and DEPLOY §1 step 11 as optional until the final phase. `productionConfigProblems()` checks them as all three or none, the key a PEM private key, with no value in any message.

7. **Push on the phone (`expo-notifications`):**
   - **Setup:** the config plugin goes in `app.json`, with no icon or colour beyond the defaults until the final phase's store assets. One Android channel, "Work alerts", with its name in the app's catalogue.
   - **Permission:** asked once after the first unlock, with a sentence saying what alerts are for (Android 13 and later). If the person declines, Settings offers Turn on alerts.
   - **The token:** the phone's FCM token (`getDevicePushTokenAsync()`, not Expo's token) goes to the push-token route at each start when it has changed, and on the token listener. The app clears it on sign-out.
   - **Without Firebase in the build:** there is no `google-services.json` until the final phase's Firebase project, so getting the token fails. The app then says in Settings that alerts on this phone are not set up yet, sends nothing and never crashes. `android.googleServicesFile` is added by the final phase's slice with the project, not here (lead to confirm).
   - **A tap:**
     - It opens F3's job screen for the notice's project when the project is in the phone's working set, and Today otherwise. A locked app opens it after the unlock.
     - A notice whose recipient is not the person signed in opens Today. A token belongs to the installation, so on a shared phone the earlier person's last alert can still arrive just after another person signs in. Its words carry nothing personal (a known limit; lead to confirm).
   - **With the app open:** the alert shows as a banner too, and a visit or material notice starts a pull at once.

8. **Navigation** (`apps/field/src/navigation/maps.ts`):
   - **With a map point:** a `geo:` link at the site's point, labelled with the village.
   - **With none:** a `geo:0,0?q=` search for the village, tehsil, district, PIN and state, from F2's `customer_sites` record. There is never an address line or a customer name.
   - **With no maps app:** `Linking.openURL` is called directly. If it fails, the app opens `https://www.google.com/maps/search/?api=1&query=…` in the browser. `canOpenURL` is not used, because Android 11's package visibility would need a manifest `<queries>` entry.
   - **The button:** Directions, in the place F3's job screen leaves (one line). It is hidden when the site has neither a point nor a village.
   - The point goes only to the phone's own maps app, by the person's own tap.

9. **The version gate in the app** (FLD-03; ADR 0012: an old client never writes with a retired contract):
   - **What F1 built stays:** the server's `app_update_required` on every mobile route, before anything is read, and the app's full-screen gate with the Play Store button.
   - **The minimum is kept on the phone:** the minimum from the last `/me`, or from any `app_update_required` answer. The gate then holds after a restart with no network. A kept minimum only rises, unless a newer `/me` says otherwise.
   - **New work is blocked below the screen too:** while the gate is on, `enqueue()` and `addPhoto()` refuse, and the uploader stops. The presign is a mobile route and answers `app_update_required` anyway.
   - **What waits is said:** the gate shows how many changes and photos are kept on this phone, and that they are sent after the update. A Play Store update keeps the app's data.
   - **Nothing is lost across an update:** the store's next version (4, after F3's 3) migrates with every unsent command and photo kept. A jest test opens a version-3 store with waiting commands and photos at version 4.
   - **`latestAppVersion` (lead to confirm):** Settings says a newer version is on the Play Store, with Open. It never blocks.

10. **`MOBILE_JWT_*` required on production (STATUS follow-up):**
    - `productionConfigProblems()` refuses to start production (`BOS_ENVIRONMENT=production`) without both halves of the field app's key pair. `mobileKeyProblems()` already checks their form when set. Dev and staging stay optional (lead to confirm), so a deployment without the pair still starts there and the mobile routes answer unavailable.
    - **For the owner:** production holds no pair today (STATUS's read-back lists none), so the first release that carries F5 would refuse to start. Before approving that release, the owner makes a pair (`pnpm --filter web exec tsx scripts/mobile-keys.ts`) and sets both in production's Vercel project, marked Sensitive.
    - The lead adds this to STATUS's Waiting on the owner and to DEPLOY §1 steps 11 and 12 in this slice's pull request.

11. **The web:**
    - **Copy:** Settings › Notifications gets its sentence and the new kinds' labels, and the centre shows the new kinds with their links. No new page and no new menu entry. `js-budget.json` changes only as measured (a checks change: the owner's `checks-ok`).
    - **Journey:** `apps/web/e2e/field-notices.spec.ts`. A Project Manager confirms a visit for a seeded Field Engineer on `/projects/schedule`. The engineer signs in on the web, finds the visit notice in Notifications, and opens the project from it. Axe runs, and one snapshot is taken with the time masked.

12. **What the cloud runs, and what goes to the owner's phone check** (device builds cannot run in a seat or in a cloud session):
    - **CI's Field app native build** (`ci.yml` job `android`; not a required check; it runs when `apps/field` or the lockfile changes):
      - `expo prebuild` and Gradle `assembleDebug` prove that `expo-notifications`, `expo-image-manipulator` and `expo-file-system` compile and link with their config plugins, and that the manifest gains the notification permission. The APK is kept 7 days.
      - The job does not run the app. It has no `google-services.json`, so its build cannot get an FCM token. The debug APK loads its JavaScript from a development server.
    - **The app's jest tests** (`pnpm --filter @shakti/field test`, in CI's unit job):
      - the uploader on LokiJS with a stand-in store and office: a kill during the PUT, an expired address, a lost `complete` answer, a file the sweep refused, a photo gone from the phone, one completed file per photo, no command sent before its photo completes, and the local copy deleted only after `complete`;
      - compression's sizing as a pure function;
      - the maps link with a point, without one, and with neither;
      - the gate: the kept minimum offline, the counts, `enqueue()` and `addPhoto()` refused;
      - the store's migration from version 3 with waiting work;
      - the token's registration, a decline, a build with no Firebase, and a tap's route, with `expo-notifications` mocked.
    - **The web security suite** (`apps/web/tests/`, the real routes on Postgres):
      - **The push-token route:** the version gate first; the bearer's phone only; the cap; sign-out, revoke and reuse clearing the token; another person's sign-in on the installation leaving the earlier person no target.
      - **Delivery to phones:**
        - only live phones of the recipient;
        - held in quiet hours, and off by the kind's switch;
        - no other kind ever reaches a phone;
        - a gone token forgotten;
        - with FCM off, recorded `none`.
      - **The new kinds:** each once per person and reason, to the right people, and nothing in another company.
      - **The FCM adapter:** against a stand-in `fetch`, the assertion's claims, the two fixed hosts, and no token in any log line.
      - **`productionConfigProblems()`:** its new cases.
    - **The db security suite:** the new definers' execute grants, `app_user` still reading no `push_token`, and the two checks carrying every kind.
    - **The owner's phone check** (after integration: CI's debug APK with the development server on a PC day, or the first EAS build of the final phase; the report lists the steps for the lead to hand to the owner; not a gate for the merge; recorded in §11's F1–F5 row):
      - Take photos in airplane mode, and see how large they are.
      - Close the app from the recent apps, then reopen it online. Each photo shows waiting, sending, then sent, and the web shows each record once with its photo.
      - Start a batch of photos sending, press Home, wait, and see them finish.
      - Directions opens the maps app at a site's point, and by village for a site with none.
      - The update gate: run the development server with `FIELD_MIN_APP_VERSION` above the app's version, open the app offline then online, and see what waits kept.
      - The alerts permission prompt, and "not set up yet" in Settings. A real push waits for the Firebase project of the final phase.

**Early check (Tier B):** once the migration, the definers, the push-token route, the FCM adapter, the phone delivery, the notice kinds, `productionConfigProblems()`, the uploader's logic and their tests are committed, write a short report and push `report: f5-uploads-push early check`, then stop. The tests to commit first:
- **Phones as push targets:**
  - only the recipient's live phones;
  - none for a revoked, signed-out or expired phone, or after another person's sign-in on the installation;
  - held in quiet hours and off by the kind's switch, as for browsers;
  - no kind outside point 6's four ever reaches a phone;
  - a gone token forgotten;
  - FCM off recorded `none`.
- **The push-token route:** the version gate first, the bearer's own phone only, the cap, and every sign-out clearing the token. `app_user` reads no `push_token` on either pool.
- **The new kinds:** each written once per person and reason, to the people point 6 names, and nothing in another company. The two checks carry every kind on `main`.
- **Upload resume** (jest on LokiJS):
  - a kill during the PUT;
  - an expired address;
  - a lost `complete` answer;
  - a file the sweep refused.

  In each case there is one completed file per photo, no command is sent before its photo completes, and the local copy is deleted only after `complete`.
- **`MOBILE_JWT_*` on production:** missing on production is refused; missing on dev or staging is accepted.

Files owned:
- **The app:**
  - `apps/field/src/uploads/**` (the uploader, compression and the photo state component), `apps/field/src/push/**` and `apps/field/src/navigation/**`;
  - the store's version 4 and its migration;
  - the version gate's changes to F1's `update-screen.tsx` and `src/auth/session.ts` (the kept minimum only);
  - the plugin lines in `app.json`.
- **The web:**
  - `apps/web/src/notifications/fcm.ts` and the phone delivery in `apps/web/src/workers/notify/deliver-notices.ts`;
  - `apps/web/src/auth/mobile-push-token.ts` and `apps/web/src/app/api/v1/auth/mobile/push-token/route.ts`;
  - the four notice kinds' people-finding in `packages/domain/src/commands/notifications/*`, and their contracts;
  - `app.notice_phone_targets()`, `app.forget_phone_push_tokens()` and the kinds' definers, with their migrations;
  - the production lines in `productionConfigProblems()`;
  - the journey `field-notices.spec.ts`.

Do not touch:
- F3's job and Today screens, beyond the Directions button and each photo's state line;
- F4's check-in and expense screens, beyond each photo's state line, and F4's three upload steps (move them, do not fork them);
- F2's engine core, beyond taking the upload out of the push round;
- J5's slot commands, beyond the one emit on cancel;
- J9's booking tool, messages and handler, beyond combining the notice with its handler in the registry;
- J6's and D2's tables and commands, beyond subscribing to their two events;
- browser push (`web-push`) as it behaves today;
- the files sweep and the upload limits;
- the field app's Sentry setup (`apps/field/src/observability/**`);
- `.github/workflows` and every checks file except `js-budget.json` as measured;
- `package.json` and the lockfile (the lead adds `expo-file-system`, point 3).

Review checklist:
- No push reaches a phone that is signed out, revoked, expired or another person's. A push token is in no log, audit row, Sentry event or DTO, and `app_user` still reads no `push_token`.
- Quiet hours and the per-kind switches hold for phones exactly as for browsers, and a held push is never sent later.
- A push carries only the catalogue's words and ids.
- Across a kill, an expired address and a lost answer, each photo becomes one completed file. No command reaches the office naming a file that did not complete.
- The PUT carries only the presign's headers, never the bearer.
- A photo's local copy is deleted only after `complete`, and the camera's cache copy is not left behind.
- Below the minimum, the app blocks new work offline after a restart, and nothing waiting on the phone is lost across the update.
- Production refuses to start without `MOBILE_JWT_*`. `FCM_*` are all three or none, and no message names a value.
- The two type checks carry every kind on `main`'s latest, and every new definer checks the notify sender.
- No package was added beyond the lead's `expo-file-system`, and no Sentry call.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched (`@shakti/field`'s jest included);
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json` (the app's catalogue included);
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration. The app cannot be built or run on a seat either: point 12 says what CI and the owner's phone check cover.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: f5-uploads-push <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: f5-uploads-push blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; F4's, J6's, D2's, J9's and F3's land before yours). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test (FCM and Google's token service included); a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order):**
- `f4-attendance-expenses`: attendance and expenses, the phone's photo pipeline and the store's version 2. **F5 waits for its merge** (through F3).
- `j6-qc-costs`: checklists, QC inspections and cost lines; `projects.qc.rejected`. **F5 waits for its merge** (through F3).
- `tc3-reconciliation`: payment reconciliation (Phase 5).
- `d2-dispatch`: dispatch, challans and the e-way bill gate; `inventory.dispatch.departed`, and its e-way bill notice kinds, which the two type checks must keep. **F5 waits for its merge** (through F3).
- `tc4-connector-updates`: the Tally connector's updates (Phase 5).
- `j9-visit-booking`: visit booking and the customer's messages; `projects.visit.booked` and its handler in the worker registry. **F5 waits for its merge.**
- `hp1-help`: help and guides (Phase 7).
- `au1-autonomy`: agent autonomy (Phase 6), with the agent refusal sweep.
- `dp1-privacy-rights`: privacy rights (Phase 7). If it merges first, check whether its erasure of a person reaches `mobile_devices.push_token`.
- `j4-subsidy`: PM Surya Ghar and subsidy gates.
- `j7-whatsapp-documents`: document collection on WhatsApp.
- `sr1-hardening`: SR1 part two (Phase 7).
- `chore/chromium-158`: the print engine's update (#342, held for the owner).

Not in the queue yet, and named above: **F3** (`feat/f3-field-jobs`, brief drafted; **F5 waits for its merge**), and J11 (handover; its alerts to the engineer, if any, follow point 6's pattern).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json` (the web's and the app's), `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `NOTICE_TYPES` and the notice events, `MACHINES_IN_USE`, the sync collections registry, the file purposes' readers and writers, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 04-12-2026, built (cloud, the lead's VM: worktree `f5-uploads-push`, Postgres 54380, port 3080), Opus 5.5 at high
Built in full in one lane: the lead asked for the built report, not the early check. `main` was taken in first by a merge commit (`6b351c756`). The migrations follow `main`'s last, with later journal times.

**What was built**
- **Database:**
  - `0366_f5_uploads_push.sql`:
    - both notice type checks gain the four new kinds, keeping every kind of `main`'s latest (`NOT VALID`);
    - the index `mobile_devices_push_token_idx`.
  - `0367_f5_uploads_push_rls.sql`:
    - the trigger `app.mobile_devices_clear_push_token()`: a revoked phone holds no token, on insert or update, and the phones already signed out were cleared once;
    - the definers `app.notice_phone_targets()`, `app.forget_phone_push_tokens()`, `app.notice_visit_people()`, `app.notice_qc_submitter()` and `app.notice_dispatch_project_people()`. Each is `security definer` with an empty search path, calls `app.require_notice_sender()` first, and is executable by `app_user` alone.
- **Contracts:**
  - the kinds `visit_assigned`, `visit_cancelled`, `qc_rejected` and `material_dispatched`, and `PHONE_NOTICE_TYPES`;
  - the `PushTargetDto` union (browser or phone) and `RecordPushInput.goneTokens`;
  - `MobilePushTokenRequest` and `MobilePushTokenResponse`, the endpoint row and its fixture;
  - the event `projects.visit.cancelled`; `projects.qc.rejected` subscribed; the meanings of `inventory.dispatch.departed` and `projects.visit.booked` name who is told.
- **Domain:**
  - `notify.ts`: each new kind's people, once per person and reason. `recordPush` forgets gone tokens and audits counts only.
  - `write-notices.ts` (`pushTargetsOf()`, phones only for the four kinds) and `push-plan.ts` (phones counted with browsers).
  - `projects.slot.cancel` emits `projects.visit.cancelled` for a confirmed visit only.
- **Web:**
  - `notifications/fcm.ts`, the FCM sender:
    - FCM's HTTP v1 API, signed with a `jose` RS256 assertion; the access token is kept until 5 minutes before its end;
    - `fetch` reaches only the two hosts, with `redirect: 'error'` and a 5-second limit;
    - each send answers `ok`, `gone` or `failed`; the sender is off without all three `FCM_*`.
  - `workers/notify/deliver-notices.ts`: the phone sender beside the browser's. `phoneMessageOf()` carries the catalogue's words and ids only.
  - The worker wiring: `notify-event.ts`, `workers/events/registry.ts` and `workers/qstash.ts`.
  - The push-token route: `auth/mobile-devices.ts` (`setPushToken`, which moves a token off any other phone), `auth/mobile-push-token.ts` and `app/api/v1/auth/mobile/push-token/route.ts`.
  - `auth/deps.ts`: production refuses to start without both `MOBILE_JWT_*`; `fcmConfigProblems()`.
  - The notice links and audit labels, the Settings › Notifications sentence, `en.json`, and `scripts/measures/safety.ts` (`FCM_*` kept from the measuring server).
- **The app (`apps/field`):**
  - **The store's version 4:** each photo's `upload_key`, `expires_at`, `tries`, `next_try_at`, `last_reason` and `began_at`.
  - **Compression** (`uploads/compress.ts`): the longest edge at most 1,600 pixels, JPEG at 0.7.
  - **The uploader** (`uploads/uploader.ts`), with its context, each photo's state line and the Settings panel. F4's three steps moved there from the engine's push round. The bytes go through `File#createUploadTask`, binary, with exactly the signed headers.
  - **The update gate:**
    - the minimum and the latest version are kept on the phone (`auth/session.ts`, `auth/token-store.ts`);
    - while the gate is on, `enqueue()` and `addPhoto()` refuse and the uploader stops;
    - the gate counts what waits on the phone (`screens/update-screen.tsx`);
    - Settings names a newer version.
  - **Alerts** (`push/*`): the Work alerts channel, the permission, the token and the taps.
  - **Directions** (`navigation/maps.ts`) on the job screen.
  - **Each photo's state line** on the survey, checklist, material, signature and expense screens.
  - The wiring and the copy: `app/_layout.tsx`, `app.json` (the `expo-notifications` plugin) and `messages/en.json`.
- **Journey:** `apps/web/e2e/field-notices.spec.ts`, with its seed `e2e/setup/field-notices.ts`, `FIELD_NOTICES_JOURNEY` in `e2e/support/users.ts` and its line in `e2e/setup/seed.ts`.
- **Spike:** `packages/domain/tests/spike/f5-notices-explain.ts`.
- **Copy-lint:** the app's five button keys in `tools/copy-lint/copy-lint.config.json`.
- **Documents:**
  - API §3.1, the route's row;
  - SECURITY §2 (alerts on the phone) and §5 (what FCM receives);
  - DEPLOY §1 steps 11 and 12 (`MOBILE_JWT_*`, `FCM_*`);
  - `.env.example` (`FCM_*` empty, with a note);
  - "Built (F5)" in phase4 §9.2;
  - `docs/data/`, regenerated.

**Tests added (counts as run)**
- **`@shakti/field` jest:** 139 in 23 files, all passing. New or rewritten:
  - `uploads/uploader.test.ts` (15):
    - a kill during the PUT, an expired address, a 403 from the store, a lost `complete` answer;
    - a file the sweep refused, and one the checks refused;
    - a photo gone from the phone;
    - one completed file per photo, and no command before its photo completes;
    - the local copy deleted only after `complete`, and the PUT carrying only the signed headers;
    - the back-off, the gate, the owner, the status and the loop.
  - `uploads/compress.test.ts` (4), `navigation/maps.test.ts` (6) and `push/alerts.test.ts` (9).
  - `jobs/store.test.ts`: a version-3 store with a waiting command and photo opened at version 4 on LokiJS, then sent.
  - `auth/session.test.ts`: seven gate cases.
  - `auth/api.test.ts`: the upload task and the push-token call.
  - `sync/engine.test.ts`: refusals while the gate is on.
  - `screens/screens.test.tsx`: the gate's counts.
- **`@shakti/domain` security suite:**
  - `tests/commands/field-notices.test.ts` (11): the four kinds, to the right people, once each; the other company; the definers refused to a person; phone targets and the trigger; quiet hours and the switch; a gone token forgotten and not audited.
  - `schedule.test.ts`: the cancel's emit.
  - Together, 39 passing.
- **`@shakti/db` security suite:** `tests/security/field-notices.test.ts`, 10 tests:
  - the five definers' grants and settings;
  - the notify-sender check before any read;
  - `push_token` read by neither request pool;
  - the trigger;
  - both checks equal to `NOTICE_TYPES`.
- **`web` security suite:** `tests/field-push.test.ts` (9):
  - the route's refusal order, the cap, and a token moved between phones;
  - every sign-out leaving no token;
  - delivery to live phones and browsers, a gone token forgotten, FCM off recorded `none`;
  - the message carrying keys only.
- **`web` unit:**
  - `notifications/fcm.test.ts`: the assertion's claims, the two hosts, the token's caching and renewal, a 401, gone and failed, and nothing secret in a log;
  - `auth/deps.test.ts`: three production cases for the field app.

**Checks run** (each through `tools/integration/heavy.sh`, on this worktree's Postgres):
- **Typecheck:** `@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web` and `@shakti/field`, each exit 0.
- **Lint and format:**
  - `pnpm exec eslint --max-warnings 0` on `apps/field`, `apps/web/src`, `apps/web/scripts`, `apps/web/e2e`, `apps/web/tests`, `packages/domain`, `packages/contracts` and `packages/db`: each 0 problems;
  - the final `pnpm lint`: exit 0;
  - `pnpm format:check`: "All matched files use Prettier code style!";
  - `pnpm copy-lint`: "catalogues and templates are clean".
- **Unit tests:**
  - `@shakti/field` jest: 23 suites, 139 passed;
  - `@shakti/contracts`: 29 files, 356 passed;
  - `@shakti/db`, including the data documents' check: passed;
  - `@shakti/domain`: passed;
  - `web`: 203 files, 1,498 passed, 1 skipped.
- **`pnpm test:security`:**
  - `@shakti/db`: 95 files, 3,005 passed;
  - `@shakti/domain`: 155 files, 2,345 passed;
  - `web`: 56 files, 619 passed, 2 skipped.
- **Generated documents:** `pnpm db:docs` (regenerated) and `pnpm --filter @shakti/domain machines:docs` (no change).
- **Build:** `pnpm build` exit 0; `pnpm --filter web js-budget`: "Every page is within its budget (114 pages)".
- **The journey** `field-notices.spec.ts`, after `e2e:seed` on this worktree's database (not a fresh one) against the build on port 3080: 22 passed (the setup and the journey in `desktop-light`, `desktop-dark` and `phone`).
  - The first run failed on a locator of the journey's own, fixed in `1a69b67ee`.
  - The screenshot `field-notice-visit` was made locally and not committed. The lead makes the Linux baselines at integration, in the Playwright image on a fresh database.

**EXPLAIN (ANALYZE, BUFFERS)** (`f5-notices-explain.ts`, 20,000 made-up phones, a quarter live with a token):
- `app.notice_phone_targets()`, five people: Bitmap And of `mobile_devices_user_device_unique`, `mobile_devices_live_device_idx` and `mobile_devices_push_token_idx`; 9.0 ms.
- `app.forget_phone_push_tokens()`, three tokens: Index Scan on `mobile_devices_push_token_idx`; 0.2 ms.
- The other three definers each read one row by its key (`qc_inspections_pkey`, `dispatches_entity_state_idx` on the id, and the visit's id). On the near-empty local tables the planner chose sequential scans for `schedule_slots`, `projects` and `project_assignments`, each 0.1 ms or less. No list or search is added.

**Skills loaded:** none. `add-command` and `add-table` did not apply: no new command or table. `supabase-postgres-best-practices` exists only on the PC.

**Deviations from the brief, and decisions it did not settle**
1. **`turbo.json` is unchanged.** Point 6 asks for `FCM_*` in `web`'s lists, but `turbo.json` is a checks file and the lead asked to avoid one. Nothing reads `FCM_*` at build or test time: the adapter reads them at run time, and its tests pass values in. When the final phase sets them, the three names go into `turbo.json` in a pull request with the owner's `checks-ok`. No checks file changed; `js-budget.json` is untouched.
2. **Telling a file the sweep refused from one the checks refused.** F4's `/files/:id/complete` answers a settled file as it stands: `rejected` both for an upload the sweep abandoned and for one the checks refused.
   - The uploader begins a new file on `rejected` only when the phone began that file 12 hours ago or more, or does not know when (a photo from before the update).
   - Otherwise the photo keeps its file, and its command is refused to To check by F4's rule. A photo the checks refuse is therefore never sent again and again.
   - The column `began_at` keeps the file's first presign.
3. **A failing photo never holds the queue.** It backs off by its own tries, or by the server's `Retry-After` when that is longer, and the next photo is tried. No signal ends the run.
4. **A retry within an address's life presigns the same key:** the same file, at a fresh address. Past its end, or after the store's 403, it gets a new key and a new file.
5. **The maps search** is village, tehsil, district, PIN and "India". The phone keeps a site's state only as its GST code, which no maps app reads.
6. **The gate's kept minimum:**
   - a refusal that names no minimum keeps at least the next patch above this app, shown without a version number;
   - a refusal only raises a known minimum; only `/me` lowers it;
   - the minimum and the latest version survive a sign-out; the person's id and the sent alert token do not.
7. **Alerts:**
   - Android's own prompt, asked once after the first unlock. The reason for alerts is in Settings › Alerts, with no screen before the prompt.
   - Turn on alerts asks again while Android allows it, then opens Android's settings.
   - A tap opens a job only for the person signed in (their id is kept from the sign-in answer).
8. **One trigger clears the token on every revocation,** instead of an edit to each sign-out path.
9. **The camera keeps quality 0.6** before the compression to 0.7.
10. **A visit moved to another engineer tells only the new one.** The brief's follow-up stands.
11. **Earlier tests changed to the new design:**
    - F1's gate test now expects the kept minimum;
    - an F3 offline-day test needs a second Send now for a photo whose presign failed once;
    - F4's `sendPhoto` tests use the upload task.
12. **One offline install, no lockfile change:** `pnpm install --frozen-lockfile --offline` ran once to link the lead's `expo-file-system` into `apps/field`.

**For the owner**
- **Before approving the first production release that carries F5:**
  1. Make the field app's key pair with `pnpm --filter web exec tsx scripts/mobile-keys.ts`.
  2. Set `MOBILE_JWT_PRIVATE_KEY` and `MOBILE_JWT_PUBLIC_KEY` in production's Vercel project, marked Sensitive.

  Production refuses to start without them.
- **In the final phase, with the Firebase project:**
  - `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` on each environment;
  - the app's `google-services.json`;
  - the three names in `turbo.json`.

  No key is in any file.
- **The phone check** (CI's debug APK on a PC day, or the first EAS build):
  - Take photos in airplane mode and see their size.
  - Close the app from recent apps, then reopen it online. Each photo shows waiting, sending, then sent, and the web shows each record once with its photo.
  - Start a batch of photos sending, press Home, and see them finish.
  - Directions opens a site with a map point, and a site without one.
  - The gate: run with `FIELD_MIN_APP_VERSION` above the app's version, open the app offline then online, and see what waits on the phone counted.
  - The alerts prompt, and "not set up yet" in Settings.

**Unfinished or uncertain**
- The journey's three Linux baselines (`field-notice-visit`), for the lead at integration.
- The app is not built or run here. CI's `android` job and the owner's phone check cover the native side: the plugins, the upload task and the notification permission.
- **Uncertain:** `/files/:id/complete` answers a settled file as it stands but does not say why it was refused. If the owner's check shows photos taking a day or more between their PUT and `complete`, the server could answer the sweep's refusal with its own reason (`file_upload_abandoned`), and the uploader would no longer need the 12-hour rule. That route is F4's, so it was not changed here.

### 04-12-2026, the fix round (cloud, the lead's VM: worktree `f5-uploads-push`, Postgres 54380), Opus 5.5 at high

**Fixes**, one line per finding of the review:
1. One uploader per app run: `appUploader()` (new, `apps/field/src/uploads/app-uploader.ts`) keeps the person's uploader across a lock, and another person signing in retires the one before. The uploader's `blocked` is now "the session is not `ready`", read before each photo and between presign, the PUT and `complete`, so a lock or sign-out stops a run at its next step. A loop that finds a run still going waits for it (`idle()`) instead of starting a second. `cameToForeground()` drops the access token with the lock. Tests: a lock during a PUT takes no step while locked and completes once after the unlock, with at most one step going; an unlock before the PUT ended waits for that run; another person's uploader stops the first; the unlock fetches a new access token.
2. The FCM access token is kept per process (a module cache keyed by a digest of the service account), until 5 minutes before its end, and concurrent callers share one token call. A 401 drops it, and a failed token call lets the next send ask again. Tests: 8 concurrent sends and the next batch's sender make one token call; a failed token call is asked again.
3. DATABASE lists the five definers beside `app.notice_push_targets()`, and the `mobile_devices` row names `POST /auth/mobile/push-token`, the trigger `clear_push_token` and the index `mobile_devices_push_token_idx`.
4. After `UPLOAD_REFUSED_CAP` (3) refusals by the store in a row, a photo waits for Send now: a run skips it and `nextDueAt()` leaves it out. Test: three refusals hold the photo past its back-off, and Send now sends it.
5. `app.notice_dispatch_project_people()` joins only the order's live project (`p.state <> 'cancelled'`), edited in this branch's own 0367. Test (domain): a delivery for an order with a cancelled project and a live one tells only the live project's people.
6. The visit notice's dedupe key is the event's id, so a repeated delivery is one notice and a visit moved away and back tells again; the appendix's wording follows. Test (domain): a repeated event gives no notice, and a move back to the first time tells again.
7. `opened()` saves `/me`'s principal id, so a phone signed in before F5 opens an alert's job. Test: a phone without the id has it after the unlock.
8. Alerts not granted, after the office had the token: `null` is sent once and the kept token forgotten (`tokenStore.forgetSentAlertToken()`); turned on again, the token is sent again. Test in `alerts.test.ts`.
9. The update gate counts only `pending` commands and photos not `photo_missing`. Test: a command in To check and a photo gone from the phone are not counted.
10. `PhotoState` depends on whether its own photo is sending and whether it landed, not on the whole status. Test (new `photo-state.test.tsx`): another photo's progress reads nothing, and its own sending reads once.

**Tests added:** field 9 (session 2, uploader 4, alerts 1, screens 1, photo-state 1), web 2 (`fcm.test.ts`), domain 1 new case and 1 extended (`field-notices.test.ts`).

**Other checks (through the lock):**
- `field` jest: 148 passed (24 suites). `field` typecheck: exit 0. `pnpm exec eslint apps/field --max-warnings 0`: clean.
- `web` typecheck: exit 0. `web` vitest `src/notifications` and `src/workers/notify`: 14 passed; `fcm.test.ts` 8 passed. Lint of `apps/web/src/notifications`: clean.
- `@shakti/domain` and `@shakti/db` typecheck: exit 0. Lint of `packages/domain/src/commands/notifications` and `packages/domain/tests/commands`: clean. Prettier on every edited folder: clean.
- `pnpm lint` (whole repository): exit 0.

**The security suites (the slot's database recreated empty by the lead; `pnpm test:security` through the lock, three runs):**
- The three named files, in the last run: db `tests/security/field-notices.test.ts` 10 passed; domain `tests/commands/field-notices.test.ts` 12 passed; web `tests/field-push.test.ts` 9 passed.
- Last run:
  - db: 3,005 passed (95 files);
  - domain: 2,346 passed (155 files);
  - web: 618 passed, 2 skipped and 1 failed (56 files).
- F5's own failure, fixed: the new cancelled-project case (finding 5) set the project's state directly, and `projects_guard` refused it. It now passes the guard the way `dcr-loan-gates.test.ts` does (`session_replication_role = replica` in its transaction), and the file passes, 12 of 12.
- Not F5's, `db` `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope", first run only: on the empty database no file had yet left a `pin_codes` row. The test expects more than none for a table without `entity_id`. Run alone afterwards it passed, 362 of 362. F5 touches neither the table nor the test.
- Not F5's, `web` `sync.test.ts` "pages a round and carries on from each page", last run, and again when run alone: the database had taken the db and domain suites three times, so the manager's whole pull holds 391 changes, 368 of them reference items. At 3 a page that is more than `pullAll`'s 99-page limit. F5 adds no item and does not change the paging; its one edit to this file is the collection filter after the paging. On a fresh database with one run the round fits.

**Decisions the review left open:**
- Finding 1 takes the review's first way, one uploader per app run, rather than a stop flag, with the session's state as the stop between steps.
- Finding 4's cap is 3 refusals in a row.
- Finding 6 keys on the event's id, not on the slot, the start and the assignees.
- Finding 8 forgets the kept token only when the office answered `null`, so a phone with no signal tells it at the next start.

## Review

### 04-12-2026, slice reviewer (cloud VM, worktree `f5-uploads-push`, Postgres 54331), at 7dbe89fba
Tier B review. No finding blocks the merge: nothing critical or high. The lead's points hold. A push token is read by neither request pool and is cleared by the trigger on every revocation. The five definers check the notify sender first and are executable by `app_user` alone. Only the four kinds reach a phone, under the same switch and quiet hours. The adapter logs no secret. The PUT carries only the signed headers. The store's version 4 keeps waiting work. Production refuses to start without both `MOBILE_JWT_*`. Both type checks equal `NOTICE_TYPES`, which `main` has not changed since the merge base. Three medium findings follow: two uploaders can run at once after the app's lock, the FCM access token is fetched again for every batch, and DATABASE does not record the new definers or the trigger.

| # | Severity | Where | What is wrong, and the failure | Fix | Status |
|---|---|---|---|---|---|
| 1 | medium | `apps/field/src/uploads/uploader.ts:243-286` (`runOnce`), `upload-context.tsx:45-60`, `apps/field/app/_layout.tsx:61-66`, `:93` | `ReadyApp` makes a new uploader each time it mounts, and each uploader has its own `running` flag. The app's lock (back after 5 minutes away) and a sign-out unmount `ReadyApp`. `loop.stop` then ends only the timers, so a `runOnce` already in progress keeps going through its whole queue, with the access token still in memory. After the unlock a second uploader starts on the same queue. Point 4's "the next step waits for the unlock" and "one upload at a time" do not hold. **Failure:** an engineer sends 20 photos on slow mobile data, switches to WhatsApp for 6 minutes and comes back. After the unlock both uploaders presign and PUT the same photos, doubling the data. Where one of them begins a new file (a 403, an ended address or a swept file) while the other is part-way through the same photo, the photo can end with two completed files, against "one completed file per photo". | Make the uploader one per database, not one per mount (a module-level instance, as `phoneDatabase()` is), or have `stop()` set a flag that `runOnce` reads before each photo. Add a jest case: `runOnce` in flight, `stop()`, a second `runOnce` on the same store; each photo is sent once. | plausible (code path read end to end; not reproduced) |
| 2 | medium | `apps/web/src/workers/notify/deliver-notices.ts:84`; `apps/web/src/notifications/fcm.ts:132-160` | `deliverNoticeBatch()` builds a new `fcmSender` for every batch, so the access token kept "until 5 minutes before its end" lasts one batch only. Each event that pushes to a phone signs a new assertion and calls Google's token service again. Up to `PUSH_CONCURRENCY` (8) workers can each start their own token call, because the cache is not shared while a call is in flight. Point 6 asks for the token to be kept in memory until shortly before it ends. **Failure:** once FCM is on, every visit, check and dispatch notice costs an extra round trip to `oauth2.googleapis.com` (under its 5-second limit), plus up to 8 parallel ones for a batch of several notices. Under load this risks Google's token quota and slows the notify worker. | Keep one sender per process: memoise `phoneSender()` at module level for the same three values, and share one in-flight token promise inside `fcmSender`. Add a unit case: two batches and eight parallel sends make one token call. | confirmed (read; the token cache is per instance) |
| 3 | medium | `docs/05-database.md:351` (the definers table) and `:659` (`mobile_devices`) | DATABASE lists none of `app.notice_phone_targets()`, `app.forget_phone_push_tokens()`, `app.notice_visit_people()`, `app.notice_qc_submitter()` and `app.notice_dispatch_project_people()`. It also says nothing of the trigger `clear_push_token`, which clears `push_token` whenever `revoked_at` is set, or of the index `mobile_devices_push_token_idx`. AGENTS §10 requires the module documents to match the code. **Failure:** the next slice that redefines a notice definer, or adds a sign-out path, reads DATABASE and does not learn that the trigger is what keeps a signed-out phone tokenless. | Add the five rows beside `app.notice_push_targets()` (permission, what each answers, `''`, the migration). Add the trigger and the index to the `mobile_devices` row. | confirmed |
| 4 | low | `apps/field/src/uploads/uploader.ts:207` | A 403 from the store always begins a new file and backs off, with no cap on tries. A lasting 403 (a signature mismatch, a phone clock far off) makes a new pending office file every 5 minutes, about 288 a day for each photo, until the sweep takes them. Presign's own cap bounds it. | After a few 403s in a row, keep the photo waiting with its reason and stop beginning new files until Send now. | confirmed |
| 5 | low | `packages/db/migrations/0367_f5_uploads_push_rls.sql:156-158` | `app.notice_dispatch_project_people()` joins every project of the order, cancelled ones included. `projects_sales_order_live_unique` allows one live project and any number of cancelled ones. **Failure:** for an order whose first project was cancelled and drafted again, the people of the cancelled project are told too. A person on both gets one notice (the dedupe), which may link to the cancelled project. | Add `and p.state <> 'cancelled'`. | plausible |
| 6 | low | `packages/domain/src/commands/notifications/notify.ts:363` | The dedupe key `visit_assigned:<slot>:<start>` is per person. A visit moved from engineer A to B and back to A at the same time, or moved T1, T2 and back to T1, does not tell A again: the earlier notice already holds the key. The phone does show the visit at its next pull. | Key on the event (`visit_assigned:<eventId>`), or on the slot, the start and the assignee set. Otherwise record it as a known limit beside deviation 10. | confirmed |
| 7 | low | `apps/field/src/auth/session.ts:282`; `apps/field/src/push/alerts-context.tsx:41` | The person's id is saved only at sign-in. A phone signed in before the update to F5 has none, so every alert tap opens Today, not the job, until the person signs in again, which can be up to the refresh token's life. | Save `me.principal.id` in `opened()` when `/me` answers. | confirmed |
| 8 | low | `apps/field/src/push/alerts.ts:104` | When the person declines alerts or turns them off in Android's settings, the app does not send `{ pushToken: null }`. The office keeps the earlier token and records pushes to it as sent. Point 6 names `null` for "alerts declined". | Send `null` once (through `register`) when the permission is not granted and a token was sent before. | confirmed |
| 9 | low | `apps/field/src/screens/update-screen.tsx:14-15` | The gate's count includes commands already refused to To check and photos marked `photo_missing`, then says "They are sent after the update". Those are not sent. | Count `status = 'pending'` commands and photos whose `last_reason` is not `photo_missing`. | confirmed |
| 10 | low | `apps/field/src/uploads/photo-state.tsx:38` | Each `PhotoState` reads the store again on every change of the uploader's status, including every progress tick of a PUT. A screen with many photos queries the store many times a second while one sends. | Depend on `status.landed` and on whether this photo is the one sending, not on the whole status object. | confirmed |

**Integration notes (not findings):**
- `main` moved after the build: DP1 (#375) holds 0366 to 0372, so F5's `0366_f5_uploads_push` and `0367_f5_uploads_push_rls` clash in name, snapshot and journal. Renumber them after 0372, with journal times after `main`'s. DP1 redefines neither notice type check, `app.require_notice_sender()`, `app.notice_recipient_ok()` nor anything on `mobile_devices`. Its erasure is of customers and does not reach `push_token`. Both checks are therefore still complete against `main`'s latest.
- The QStash URL groups for the two newly subscribed types (`projects.visit.cancelled`, `projects.qc.rejected`) are made by the publisher at its first event (DEPLOY §1). Nothing is due before the migration.
- The journey's three Linux baselines (`field-notice-visit`) do not exist yet, so CI's `e2e` fails until the lead makes them.

**Checked and found sound:**
- **The push token's isolation:**
  - `app_user` and `app_reader` hold neither select nor update on `mobile_devices.push_token`; the db suite asserts it.
  - The token leaves the database only through `app.notice_phone_targets()`, into `NoticeBatchDto.targets`, and on to the sender.
  - `recordPush`'s `auditInput` records counts only; the domain suite reads every audit row of the request for the token.
  - The logger redacts the query parameters of a failed query, so a failed `forget` logs no token. The route logs nothing of the body.
- **Clearing on every sign-out:** the trigger is `BEFORE INSERT OR UPDATE`, so it covers every path that sets `revoked_at`, whoever writes it: the app's revoke, `field.device.revoke`, the account reasons, a reused refresh token, and another person's sign-in on the installation. The web suite drives each one through its real code. A revoked row cannot be given a token again. `setPushToken` writes only the bearer's live row, and answers `device_revoked` when that row is gone.
- **The five definers:** each is `security definer` with `search_path = ''`. Each calls `app.require_notice_sender(p_entity)` before any read: `notifications.send:entity`, platform-only, and the company in the request. Execute is revoked from `public`, `readonly_reporter` and `app_reader`, and granted to `app_user` only. Each filters recipients with `app.notice_recipient_ok()`. `forget_phone_push_tokens()` clears only the tokens of people with a role in the company; the domain suite proves another company's token is kept.
- **Phones only for the four kinds:** `pushTargetsOf()` adds phones only for `PHONE_NOTICE_TYPES`, and reads none when a batch has no such kind. `pushPlan()` counts browsers and phones under one switch per kind and the same quiet hours; a held push is never resent. With no `FCM_*`, phone targets are not tried and the push is recorded `none`.
- **The FCM adapter:**
  - It calls only the two fixed hosts, with `redirect: 'error'` and a 5-second limit.
  - It logs only a status. The assertion's claims are right (`iss`, `aud`, `scope`, an hour's life), and `gone` covers 404, `UNREGISTERED` and `INVALID_ARGUMENT` on `message.token`.
  - It is off unless all three `FCM_*` are set and well formed. `fcmConfigProblems()` names no value.
  - Nothing reads a secret or opens a connection at import time.
- **The message:** the catalogue's title and body, the `work` channel, and four ids in `data`. No name, number or place.
- **The worker wiring:** `notifyInputOf()` reads the right aggregate for each event: the slot, the inspection, the dispatch. The two combined handlers (`projects.visit.booked`, `inventory.dispatch.departed`) run the notice whatever the customer's message did, and rethrow its failure. Both sides are idempotent (dedupe keys). `projects.slot.cancel` emits `projects.visit.cancelled` only for a confirmed visit, with ids only. The catalogue, `events.md` and the audit label agree.
- **Production start-up:**
  - Production refuses to start without both `MOBILE_JWT_*`; dev and staging start without them.
  - One half alone is named once.
  - `FCM_*` must be all three or none. DEPLOY §1 steps 11 and 12 and `.env.example` say so.
- **The PUT:** `sendPhoto()` passes `{ ...signed.headers }` alone to `createUploadTask`, with no bearer or app header. The api test asserts the options.
- **The uploader's resume:**
  - A kill during the PUT starts again under the same key and file.
  - An ended address, or a 403, begins a new key.
  - A lost `complete` answer completes again with the same `complete_key`.
  - A `rejected` file is begun again only when `began_at` is 12 hours old or unknown, so a file the checks refused is tried at most once more and never loops.
  - A missing photo is marked `photo_missing` and leaves the queue.
  - Back-off doubles from 30 seconds to 5 minutes, and one failing photo never holds the others.
  - The engine sends a command only when each of its photos has a `file_id`.
  - The local copy is dropped only after `complete`.
- **The store's version 4:** six optional columns added by one `addColumns` step. `uploadKey` falls back to the photo's id, and the `notEq` on `last_reason` keeps null rows. The jest case opens a version-3 LokiJS store holding a waiting command and photo at version 4, and sends both.
- **The gate:**
  - The minimum is kept in SecureStore. It only rises on a refusal, and `/me` may lower it.
  - Offline after a restart the gate holds.
  - While it is on, `enqueue()` and `addPhoto()` throw and the uploader stops.
- **The web:** no new page or menu entry. `noticeHref()` sends the four kinds to the project. Every string is in `en.json`, and the app's five buttons are in copy-lint's list. No checks file changed (`turbo.json` untouched as deviation 1 explains, `js-budget.json` untouched). No package or lockfile change, and no Sentry call in the app.
- **Performance:** no new list or search. The definers read by key or index, and the spike's plans are in the Report.

**Not checked here:**
- The journey `field-notices.spec.ts`: this session cannot sign in, so it was read and not run. It confirms the visit on the board as the Project Manager, finds the notice as the Field Engineer, runs axe on the centre, snaps the notice with its time masked, and opens the project. Its seed writes fixed ids on dates in 2098, and clears the earlier run's notices first.
- No screenshot exists yet, so no layout was looked at. The web change is one sentence on Settings › Notifications.
- `pnpm build` and `js-budget`, `pnpm lint`, `pnpm typecheck` and `copy-lint`: not run again here; the builder's Report records them.
- The Android build, the upload task, the notifications module and the phone check: these need a device or CI's `android` job.

**Run (slot database 54331, through the lock):**
- `pnpm test:security` (it migrates and seeds first; exit 0):
  - db: 3,005 passed (95 files), with `field-notices.test.ts` 10 passed;
  - domain: 2,345 passed (155 files), with `field-notices.test.ts` 11 passed and `schedule.test.ts` 28 passed;
  - web: 619 passed and 2 skipped (56 files), with `field-push.test.ts` 9 passed.
- `pnpm --filter @shakti/field test`: 139 passed (23 suites).
- `web` vitest on `src/notifications/fcm.test.ts` and `src/auth/deps.test.ts`: 50 passed (2 files).

## Integration

### Integration prep (ahead), 04-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/f5-uploads-push`, branch `prep/f5-uploads-push`, Postgres 54380, app 3080; `integrate.sh` on 54340): blocked on the unit step
Ahead-prep on RP1b's prep head (the chain HP1 → J11 → #378 → AG2 → RP1b → F5), from the slice's reviewed and fixed head `4750e4b69` (saved in `../f5-uploads-push-premerge.sha`), following slice-integration §5. Parts 3 and 4, the journeys and the Linux baselines were not run: the prep stops at a unit failure outside the merge.
- **Merged commits:**
  - `main` `a00bdfd26` (DP1 #375): merge commit `4cb59ab7a`;
  - `origin/feat/rp1b-margins` `0530bd165` (RP1b #381, ahead-prepped on AG2 #380, on J11 #379, on HP1 #376, with #378): merge commit `a258117db`.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: the lockfile unchanged.
- **Migrations:** `renumber-migrations.mjs origin/main 4750e4b69` moved `0366_f5_uploads_push` and `0367_f5_uploads_push_rls` to 0373 and 0374 (after DP1's 0372); `renumber-migrations.mjs origin/feat/rp1b-margins 4750e4b69` moved them to **0384 and 0385** (after AG2's `0383_ag2_orchestrator_rls`), journal times `1796373454418` and `1796373464899`, after AG2's `1796316429166`. The second run left the first run's `0373_f5_uploads_push.sql` and `0374_f5_uploads_push_rls.sql` on disk (the script drops only files past the base's last number and the branch's own old names), which `journal.test.ts` caught ("not in the journal"); deleted in `51e12c948`: 386 SQL files, 386 journal entries. `pnpm db:generate`: "No schema changes, nothing to migrate" after each merge; `pnpm db:docs` after each. No live document cites F5's migration numbers (only this file's earlier entries, which stand as history).
- **How the conflicts were settled:**
  - `main`: the three generated `docs/data` files (`main`'s, then `db:docs`), the migration meta (the renumbering) and `copy-lint.config.json` (`merge-copylint.py`).
  - RP1b: the same, with `merge-json.py` on `en.json` ("conflicting values (main kept): []"), and `merge-copylint.py` run unchanged after renaming the hunk's `>>>>>>> origin/feat/rp1b-margins` line to `origin/main`. By hand, keeping both sides: `audit.ts` (AG2's `slaAlerted`, then F5's `visitCancelled`), `notices.ts` (J11's two CMC kinds and F5's four to the project), the event workers' `registry.ts`, `notify-event.ts` and `qstash.ts` (J11's and AG2's entries, then F5's), `catalogue.test.ts`'s subscribed list (one `projects.visit.booked`, with J9's and F5's comment), `contracts/src/notifications.ts` (the doc list, `NOTICE_TYPES`, `NOTICE_EVENT_TYPES` and the notify input union, AG2's and J11's first, then F5's), the schema's `NOTICE_TYPES` (AG2's 27, then F5's four), `notify.ts` (AG2's and J11's cases, then F5's four) and `schedule-slots.ts` (F5's `projects.visit.cancelled` for a confirmed visit, then AG2's reversal for a proposed one, two separate `if`s).
- **Redefinitions, each diffed against RP1b's head:**
  - `notifications_type_check` and `notification_preferences_type_check`: HP1's 0373 (24 kinds) ⊂ J11's 0379 (26) ⊂ AG2's 0382 (27). F5's moved 0384 rebuilt both with its own 27, without HP1's `feedback_received`, J11's `cmc_year_due` and `cmc_ending` and AG2's `project_step_late`: **rewritten** in 0384 as AG2's 27 then F5's `visit_assigned`, `visit_cancelled`, `qc_rejected`, `material_dispatched` (31, `NOT VALID` as along the chain), the same list and order as the schema and the 0385 snapshot (31 each).
  - `notifications_subject_type_check`: F5 does not redefine it; its four kinds use `project`, which AG2's 0382 list holds.
  - `app.file_purpose_grant()`, `files_purpose_check`, `app.platform_only_permissions()`: F5 touches none.
  - The rest of F5's two migrations: `mobile_devices_push_token_idx`, `app.mobile_devices_clear_push_token()` and its trigger `clear_push_token`, `app.notice_phone_targets()`, `app.forget_phone_push_tokens()`, `app.notice_visit_people()`, `app.notice_qc_submitter()`, `app.notice_dispatch_project_people()`: none exists on RP1b's head, so each is new, not a redefinition.
- **Keys used twice:**
  - **Journey project numbers, fixed:** F5's `FIELD_NOTICES_JOURNEY.projectNo` and J11's `HANDOVER_JOURNEY.due` both held `JRN/PRJ/2098-99/0171` to `0173` (and the sales orders made from them), merged without a marker. F5's move to **0201 to 0203** (free; the numbers in use run 0001 to 0193 and 0901), with a comment naming J11's; the spec reads them from the constant. F5's pictures that show the number change with it.
  - None elsewhere: the event catalogue (131 entries), `NOTICE_TYPES` (31; F5's `PHONE_NOTICE_TYPES` repeats its four by design), the notify worker's cases, the event workers and job routes, `en.json` (no key twice in any object), the copy-lint button alternation (456), the journey constants and their ids (35), and the journey days (F5's visit on 4 to 6 August at 09:00, AG2's on 11 to 13 August at 14:00, both for the Field Engineer).
  - **Help:** F5 adds no menu item and no page (it changes `settings/notifications` and adds `api/v1/auth/mobile/push-token`), so HP1's help test needs no file.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `a258117db`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`), on `a258117db`: `=== INTEGRATION FAILED`, `unit rc=1`, two db failures: `journal.test.ts` (the two leftover files above, the merge's, fixed) and `data-docs.test.ts`. After the fix, `heavy.sh pnpm exec turbo run test --continue --force` on `51e12c948`: every package passes except one db case:
  - contracts 356 (29 files); domain 3964 (158); web 1551 passed, 1 skipped (212); ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 148 (24 suites);
  - db 206 passed, **1 failed** (16 files):
    ```
    FAIL  src/docs/data-docs.test.ts > the status column of 05-database.md §6 > marks a table built exactly when a migration has created it, naming that migration
    AssertionError: mobile_devices: expected [ '0247; F5' ] to include '0247'
    ```
- **Blocked, outside the merge:** `docs/05-database.md`'s `mobile_devices` row reads `Built (0247; F5)`, written by the slice's fix round (`b41846ed7`). The test splits the status on `, `, so it fails on the slice's own head (`4750e4b69`, same line, same test, same 0247); neither merge touched the line or the test. The form the test takes is a comma (`Built (0107, AU1)`): `Built (0247, F5)` would pass. Not changed here (the lead's call). Parts 3 (`security dbverify`) and 4 (`audit build jsbudget gitleaks`), the journeys and the Linux baselines were not started.
- **Commits:** `4cb59ab7a` and `a258117db` (the two merges), `51e12c948` (the leftover migration files), all pushed to `prep/f5-uploads-push`.
- **Final tree** before this entry (`51e12c948`): `ab3eb4174aedd3e3cf920d338977aefe375f7436`.

### Integration prep (ahead) continued, 05-12-2026 (IST), the fixes and the checks (same lane and worktree, Postgres 54380, app 3080; `integrate.sh` on 54340): ahead-prepped
Nothing was merged again: the merges stand as above, `main` `a00bdfd26` by `4cb59ab7a`, then RP1b's prep head `0530bd165` by `a258117db`. F5's migrations are 0384 and 0385. The redefinitions checked are those of the entry above: both notice type checks rewritten in 0384 as AG2's 27 kinds then F5's four, and nothing else redefined. One key was used twice, the journey project numbers, and F5's moved to 0201 to 0203.
- **The status line** (`a37347b46`, the lead's call): `docs/05-database.md`'s `mobile_devices` row reads `Built (0247, F5)`; `pnpm db:docs` again (the data dictionary followed).
- **The field app's open handle** (`1ec638af2`): with the status fixed, part 2's `@shakti/field` jest passed 24 suites and 148 tests and then never exited ("Jest did not exit one second after the test run has completed"). The stuck jest process alone was stopped, so turbo, `integrate.sh` and `heavy.sh` ended and the lock was released. `--detectOpenHandles` named nothing; each suite alone, with a time limit, showed `src/jobs/store.test.ts` hanging. Its version-4 test opens the version-3 store with `extraLokiOptions: { autosave: true, autosaveInterval: 60_000 }`, so that closing it saves the rows. `testClone()` closes that store, which saves it and stops its timer, and then opens the clone with the same options, and the clone's 60-second autosave timer was never stopped. The clone now opens with `extraLokiOptions: { autosave: false }`, since it only reads what the old store saved. No jest config change and no `--forceExit`. Field: 24 suites, 148 passed, exits on its own; typecheck, `eslint apps/field` and Prettier clean.
- **Part 2 again** (`unit`), on `1ec638af2`: `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached:
  - contracts 356 (29 files); db 207 (16); domain 3964 (158); web 1551 passed, 1 skipped (212);
  - ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 148 (24 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`:
  - db 3089 passed (99 files); domain 2445 passed (162 files); web 643 passed, 2 skipped (60 files). Neither known flake (`fail-closed.test.ts`'s pin codes, web `sync.test.ts`) failed.
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, each rc=0. Audit: 5 moderate, already reviewed and ignored. Build `2 successful`, 0 cached. js-budget: "Every page is within its budget (121 pages)", `/settings/notifications` 198.4 of 199 kB, `/projects/[entityId]/[projectId]` 237.6 of 238, `/home` 195.5 of 196; at their budgets but passing: `/admin/users` 246.0 of 246, `/admin/integrations` 251.9 of 252, `/projects/cmc` 218.9 of 219, `/projects/subsidy` and `/reports` 194.9 of 195. Gitleaks: 183 commits, no leaks.
- **A journey the merge broke** (`7b6de7aae`): desktop-light's first update run failed `document-collection.spec.ts:25` twice. J7's ask opens `/projects` and clicks `JWD/PRJ/2026-27/0001`, but the list shows 50 rows and company 1 now has 52 journey projects (F5's three on top of J11's and AG2's), so that one was the 51st. The journey now opens `/projects?segment=residential_rooftop` (16 rows), with a comment saying why. Its picture is of the Documents tab alone and did not change. Lint and Prettier clean on the spec.
- **Journeys and Linux baselines**, each project on a fresh database (`fresh-db.sh shakti-pg-f5-uploads-push 54380`), `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, update with `--update-snapshots=changed`, then a fresh database and the same run without updating:

  | Project | Update run | Verify run | Pictures written |
  |---|---|---|---|
  | desktop-light | 384 passed, 2 skipped (after the J7 fix; the first run: 382 passed, 1 failed, 1 did not run) | 384 passed, 2 skipped, nothing changed | 3 |
  | desktop-dark | 365 passed, 21 skipped | 365 passed, 21 skipped, nothing changed | 3 |
  | phone | 366 passed, 20 skipped | 366 passed, 20 skipped, nothing changed | 3 |

  - desktop-light's first verify run failed only `targets.spec.ts:305`'s `home-executive` (308 pixels): "AI spending today" read ₹0.00 against ₹0.27, every month's figure equal. The run crossed midnight IST (18:30 UTC): the agents' runs were written the evening before and the picture was taken after midnight. It comes from the wall clock, not F5 or the merge. Verified again on a fresh database within one IST day, it passed as in the table.
  - **Pictures, each opened and compared with its old one:**
    - `projects.spec.ts/projects-engineer` (three projects): the Field Engineer's list gains F5's three journey projects, **JRN/PRJ/2098-99/0201, 0202 and 0203** (Gopal Ram Saran, Chomu, Farmer pumps, Site survey), since F5's seed puts the engineer on them. They sit after AG2's orchestrator project and before F3's 0161 to 0163; the page is three rows longer. These are the only pictures that show F5's journey project numbers. Only the menu and "Last change" masks, unchanged.
    - `notifications.spec.ts/notification-settings` (three projects): F5's line above "Kinds of notice" ("The Shakti Field app on your phone follows the same choices and quiet hours for visits, quality checks and material on their way.") and F5's four kinds after J11's two: "A visit was booked for you", "A visit of yours was cancelled", "A quality check you sent was turned down", "Material for your project is on its way". Masks unchanged (the menu and the top bar's icons).
    - `field-notices.spec.ts/field-notice-visit` (three projects, new): the notice alone, "A visit was booked for you", "Not read yet" and "Mark as read", with only its time masked. It shows no project number.
- **Not run again after the last fixes:** part 1. Since then only `docs/05-database.md` (with the regenerated dictionary), `store.test.ts` and `document-collection.spec.ts` changed, and each test file was linted and Prettier-checked alone.
- **Commits since the first entry:** `a37347b46` (the status line), `1ec638af2` (the open handle), `7b6de7aae` (J7's list), `543ef6616` and `bcaf91688` (desktop-light and desktop-dark pictures), `bc62eb2d3` ("test(e2e): f5-uploads-push's Linux baselines", the phone pictures), all pushed to `prep/f5-uploads-push`.
- **Final tree** before this entry (`bc62eb2d3`): `6333b30e3dd1917c96120361f583b44a8ba820ce`.

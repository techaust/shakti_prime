# The field app's screens (vs-field)

| | |
|---|---|
| Branch | `feat/vs-field` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B for part one, A for part two ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers); lead to confirm) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted by seat 6, Opus 5.6 at high, 23-12-2026; the early check and part one built by seat 13, Opus 5.6 at high, 23-12-2026; the fix round by seat 13, Opus 5.6 at high, 24-12-2026 |
| State | part one built, reviewed by seat 2 and its one fix round done and pushed; the reports are under "done" and "fixes" below |
| Next step | `feat/vs-field-2` takes this branch in, on the lead's word; the owner's `checks-ok`, since the slice adds two stand-ins to `apps/field/src/test/setup.ts`; then its integration |

## Brief
The owner approved the design on 23-12-2026. This slice makes the field app read as the drawing does: the day as a line, a job that opens on its next work, one main button under the thumb, a bar with icons that is dark at night, and letters that hold in the sun and at twice their size. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `field-system` in `docs/14-reviews/2026-12-ux-audit/` (F1 to F29), the drawing's `pages/field.js` and `pages/field.css`, the report of the lane `field` (`git show origin/design/field:docs/runs/phase7/design-proposal.md`), [the Phase 4 design §7.4, §8.4 and §8.5](../../03-roadmap-appendix/phase4.md) and [the design system](../../08-design-system.md). Load the skills `vercel-react-native-skills` and `vercel-composition-patterns` where the session lists them.

**Already mended by `fu-field-jobs`, to keep and not to build again:** F1 to F7, F13, F17, F21, F24 and F26.

**Needs, all merged first:** `vs-kit` (the sun, the ground and the higher-contrast colours in the typed export of `packages/tokens`, and its one table of icons); `fu-field-jobs`; `sr1-sessions-lockout` (the code screen, `ui.tsx`, `_layout.tsx`); `fu-projects-truth` (what a visit is called; a project of the PM Surya Ghar scheme has visits and no steps); `fu-phone-signout` (signing out from a locked phone; it has no brief and no branch yet). It does not need `vs-shell`. Every `file:line` below was read on `fix/fu-field-jobs` merged with `feat/sr1-sessions-lockout`, neither of them on `main` on 23-12-2026: find each again by its name.

**Two parts, built one after the other (lead to confirm).** The whole is longer than a day. **Part one, this branch:** points 1 to 12, the frame, the way in, Settings, Today and the job with its work. It changes no server code. **Part two, `vs-field-2`:** points 13 to 17, Check in, Claims, the list of what the phone keeps, and Changes to check, with two small server reads. The lead makes its run file from this one, and its branch starts from `main` once part one has merged, because it stands on part one's parts. **Two new writes are in neither** (points 18 and 19): each is a command with a migration, one waits for the owner, and neither holds up a screen.

**The tier (lead to confirm):** B for part one (looks, layout and where an action sits, on every screen of the app). A for part two, because it sends a person's own check-ins and colleagues' names to the phone.

**No package is installed (lead to confirm).** The app has no icon library, no `react-native-svg`, no font loader and no date picker (`apps/field/package.json`), and a builder may not add one. So: icons are small PNG files with a transparent ground, coloured by the token through the image's tint, made once from the shapes `vs-kit`'s table names; lines, dots and the borewell are plain views; the phone's own font stays, where the drawing has Inter (F29); a date is typed as DD-MM-YYYY, or picked from a month of plain buttons. If the lead would rather have `react-native-svg` and `expo-font`, they are added at the versions the Expo release names, by the lead, before the build starts.

### Part one: the frame
1. **The app's own parts** (`apps/field/src/components`; `packages/ui` is for the web and cannot be used here). Each does what the part of the same name in `vs-kit` does, with the same tokens, and takes its words from the caller: a page with the way back above its title and a bar of actions at the foot (one main, one other, and More); the band that says what to do now; a section; a label and its value; a state label with its icon; a row to open; a row with one button; an empty state with one button; a question before a serious action, which names on its button what happens; More as a sheet; a choice with a round mark and a tick with a square one, so that colour is not the only sign (F19); grey bones while something is read. `Field` gets its hint under the box, its unit, and its own error, read out with the box (F15, F29). A main button pressed too early says what is missing instead of doing nothing (F12). `Choice` moves here from `check-in-screen.tsx:12-34`. One function writes every date and hour, DD-MM-YYYY and 24 hours (F16).
2. **Light, dark and higher contrast, chosen on the phone** (F20). **New function.** Today `theme.tsx:15-25` follows the phone only and always asks for normal contrast, although `resolve(theme, contrast)` in `packages/tokens` already has both. The choice is kept on the phone, not on the person's account, so it holds before sign-in and with no signal (lead to confirm); it is read before the first screen draws, so nothing flashes white at night. The status bar and the ground behind the app follow it (`expo-status-bar` and `expo-system-ui` are installed). It covers every screen, the way in included.
3. **The bar at the foot** (F8). Today, Check in, Claims, To check and Settings, each with its icon, the count on To check, dark in dark. "Expenses" becomes "Claims". It is a bar of our own given to the `Tabs` of `_layout.tsx:170-193`, whose hidden job screens stay as they are; Today stays marked while a job is open. It is hidden while the camera is open and while the customer signs. Its words grow with the phone's text only as far as five of them fit, and the screen reader always has them whole.
4. **Back, and large text** (F9). The phone's Back closes what lies on top first: a question, a sheet, the camera. Then work goes to its job (`useBackToJob` stays the one way), and a job goes to Today. At text of 1.3 and more, a label and its value stand one above the other, the hour stands above the visit, and the foot's buttons stack; at twice the size no word is cut and the foot never takes more than half of the screen (there the buttons scroll with the page, as drawn).
5. **The way in** (F28). The logo, the same on each screen; Show password; "Forgot your password?", which opens the website's own page (`apps/web/src/app/(public)/forgot-password`) in the phone's browser (**new**, a link only). The PIN has no Continue: the fourth digit opens the app, and the sentence above says so before the person types. Tries left, choosing and confirming a PIN, the fingerprint, the authenticator code and "Update the app" keep what they do and take the new look. "Sign in with email" on the PIN screen is `fu-phone-signout`'s action: show the one it built; build none here.
6. **Settings.** How the app looks (point 2); the work at the office as four facts, changes, photos, last sent and alerts; the version; Sign out, which asks. Four things the drawing leaves out stay: Send now, Turn on alerts, the newer version on the Play Store, and the names of work not saved, before signing out. Until part two, the strip on Today opens this screen.

### Part one: the day and the job
7. **Today** (F10). The day as a line down the screen: a visit done, the sun at the present hour, the next visit in a box, the later ones. The next visit is today's first one not done. Its two buttons are at the foot: **Directions**, the main one (`openDirections()`, `src/navigation/maps.ts`), and Open the job; with no map point, Open the job is the main one. Under the line, **Waits for you**, from what the phone already has: a checklist sent back with the manager's reason, and material on its way. Then **Your other jobs**, which the drawing leaves out and which stays, since a job without a visit is reached from nowhere else. With no visit today it names the next one, from the 14 days the phone holds (`visitDaysAhead`), and opens it; with none, it says that visits show here once the manager books them. "Allow 35 minutes to get there" comes from the visit's planned travel (`travelMin`, sent already and unused), and is not shown when nobody planned it; the app never works out a time of its own. With no signal, one strip says how many changes are kept and opens their list.
8. **A job opens on its next work** (F10, F11, F23, F25, F27). The title is the customer; under it the place, the company and the project's number. Then the band with what to do now, the steps as a line with the open step holding its own work, and the site. The eight like buttons go. One pure function with its own test, `nextWork()`, decides both the band and the main button. The first that is true wins (lead to confirm the order):
   1. the job is on hold, finished or cancelled: the band says so with the office's reason, and there is no main button;
   2. a checklist was sent back: Correct the checklist;
   3. material is on its way: Record the arrival;
   4. the open step's own work: the survey, the checklist, or the signature at handover;
   5. the work of today's visit is sent: Mark the visit done;
   6. the step's check is signed off, or the step has none: Mark the step done;
   7. else the band says who it waits for, and Directions is the main button.
   **Visit done and step done are two commands and both stay** (`projects.slot.done`, `projects.milestone.complete`; `job-screen.tsx:118`, `:153`). The drawing has only the first; a step is refused at the office until its check is signed off (`packages/domain/src/commands/projects/move-project.ts:83`), so it is never offered before. Each asks first and says what it sends. More holds the survey to read, the material, earlier checks, and visit done when it is not the main one. The steps are the project's own (`stepsOf()`, `job-records.ts:232`), not the five that are drawn; a project without steps shows its visits as the line. The map point reads "On file" or "Not on file", never its numbers (F25). "To call the customer, ask the office." stays.
9. **The camera** (F25). It fills the screen, dark in every theme, with one large button and Cancel. The place is a sentence, "Place found" or "Place not found. The photo is kept with its time.", and no numbers. After the picture: Use this photo, or Take it again. It is one part for the survey, checklists, material, check-in and bills. What `fu-field-jobs` settled stays: the place is taken at the press, and Cancel is off while a photo is being kept.
10. **The survey** (F12, F18, F23). The three depths are typed beside a picture of a borewell, numbered 1 to 3 with the box each belongs to (**new**, a picture only; the boxes are complete without it and the screen reader skips it); a rooftop survey has its three boxes and no picture. "6 of 9 answered. Saved at 15:52." stands above. **Save answers goes:** what is typed is kept as it is typed, as now, and the save to the office is queued when the person leaves the survey, takes its first photo, puts the app away or submits, never at each key, and each answer keeps its own time (`editedAt`). The one main button is Submit the survey. When answers are missing, the page goes to the first one and each says so under its own box. A submitted survey is read, not shown as boxes. Submitting asks first, since nothing opens a survey again; so does removing a photo.
11. **Checklists** (F15). A count, one item under another, and each item's own error in place of one sentence for the whole page (`checklist-screen.tsx:122-140`). A checklist that was sent back opens with the manager's reason first and **the earlier answers filled in** (**new**; the phone has them in the check's own record). The office gives one reason for the whole check (`RejectQcInput`, `packages/contracts/src/projects/qc.ts:135-141`), so the app does not say which item is wrong, as the drawing does: the person changes what the reason names. An earlier photo is offered again only when this person took it, since the office refuses anyone else's, and its id never goes on the list of photos still to be uploaded (`job-actions.ts:178`). An answer whose item is gone or changed in a newer checklist is left empty. Sending asks first.
12. **Material and the signature** (F23, F27). A delivery shows its state as a label, what is on it, and one main button. **Record arrival keeps its two presses**, the photo and then the record: the lead ruled that nothing is recorded as arrived without the person's own press, and the drawing's single button would undo that. Above the pad stands what the customer signs for, in one sentence from the project's own facts; then the pad, as wide as the phone allows, and the name; Clear asks once something is drawn; the bar is hidden. After: who signed and when, and Sent or Waits to be sent. The picture itself shows while the phone still has it (point 17 says why not later).

### Part two: the person's own day
Points 13 to 17, with their files, early check and journeys, are in [their own run file](vs-field-2.md).

### Two new writes, each a slice of its own
18. **What is left over at a site** (**new**, drawn, and promised: FLD-01 in [the PRD](../../02-prd.md), [phase 4 §8.4](../../03-roadmap-appendix/phase4.md)). It cannot be built as a screen: the one command there is, `inventory.surplus.log` (`packages/domain/src/commands/inventory/surplus.ts:46`), needs `inventory.stock.adjust` for the company, which a field engineer does not hold, and it moves stock into the surplus bin at once, before anyone has the goods. It needs a command under `inventory.dispatch.arrive` for the engineer's own job, a definer, the most that may be left over, the phone's form, and a decision on whether the stock moves at the site or when the store receives it. Tier A, after part two; `vs-stock` shows it to the store. **Lead to confirm**, with the name `fu-field-leftovers`. Until then neither the row nor the menu entry is in the app.
19. **A customer who cannot draw a signature** (F22, **new**). **The owner's answer comes first:** may a customer accept a handover with a tick and a name, with the photo and the place kept? The proposal advises yes, if the electricity company and the lenders accept it, and the approval of 23-12-2026 does not say. The command needs a drawn file (`packages/domain/src/commands/projects/handover-sign.ts:64-83`) and the table keeps one, so a yes means a migration, a change of the contract and the command, and the web's project page and papers telling the two apart. Until then "Cannot sign with a finger" is not shown.

### What the drawing shows that the product does not do
| Drawn | Instead |
|---|---|
| "It is 35 minutes to Dudu" | the planned travel, when somebody planned it (point 7) |
| "At least one photo" to submit a survey | nothing requires one (`survey.ts` checks the answers only): photos are asked for, never demanded |
| An error on one item of a checklist that was sent back | the manager's reason for the whole check (point 11) |
| One button that photographs and records an arrival | two presses (point 12) |
| "Reached at 10:53", the pump's size, the reason for a refused claim | point 17 |
| Checklist items, limits, names, sums and dates | the workshop's own, from the office; nothing drawn is copied |

**Weight:** no server read is added in part one. The icons are the only new files in the app, at three densities; the report gives their total size. The day line and the borewell draw no picture file. Records are read once for a screen, as now, never once for a row.

**Early check, part one:** point 1 with its tests, the theme with its store (point 2), the bar (point 3) and `nextWork()` with its table of cases, before any screen is rebuilt.

**Journeys and pictures** (lead to confirm, since the web's tools do not reach this app: there is no Playwright, axe, `js-budget` or Lighthouse for it):
- **Journeys** run in Jest with the real router (`src/test/open-app.tsx`). Part one: Today, the job, the checklist with a photo, sent, visit done, back to Today, with no signal; the survey left half done and opened again; a checklist sent back and corrected; the signature; Back from a sheet, the camera, the work and the job; the theme and contrast kept across a restart and a sign-out.
- **Each screen is also tested** for the names, roles and states of what can be pressed, for 44 px, and for text at 1, 1.3 and 2. The colour pairs are checked in all four themes from the tokens, and `class-names.test.ts` stays green.
- **Pictures:** the screens drawn in the installed Chromium at 360 px from a stand-in kept outside the repository, as the audit made its own; light, dark, both with higher contrast, and text at twice its size; each opened and looked at beside the drawing, and named in the report.
- **On a real phone:** CI builds a debug app when `apps/field` changes. Sunlight, TalkBack, the camera, the keyboard over the foot and Android's own Back are named as not checked until a person has tried them.

**Files owned, part one:** in `apps/field`: `app/_layout.tsx`, `app/index.tsx`, `app/settings.tsx`, `app/job`, `src/components`, `src/theme.tsx`, `src/jobs`, `src/navigation`, `src/capture/device.tsx`, `src/capture/draft-kinds.ts` (the survey's and the checklist's), `src/push/alerts-panel.tsx`, `src/sync/sync-status-panel.tsx`, `src/uploads/upload-panel.tsx`, `src/uploads/photo-state.tsx`, the opening screens and `settings-screen.tsx` in `src/screens`, `assets` (new), `tailwind.config.js`, `app.json` (the system's look only), and the tests of these. From `check-in-screen.tsx`, only the move of `Choice`. The lines of `phase4.md` §8.4 that become untrue.

**Do not touch:** `packages/ui`, `packages/tokens` and `docs/08-design-system.md` (`vs-kit`: a colour or an icon that is missing is reported); `src/auth` (`sr1-sessions-lockout`, `fu-phone-signout`); how the engine sends and the uploader works, beyond `resolve()`; every page of `apps/web` (a project's page, visits and papers are `vs-projects`', leftovers and returns `vs-stock`'s, claims to approve `vs-money`'s); any command, state machine, permission or policy; `package.json` and the lockfile.

**Review checklist:**
- The 10/10 checklist of `visual-build.md`; its points 6, 7 and 8 are met by the tests and pictures above, and what no session can check is named, not claimed.
- Nothing the fix slices mended comes back: Back from work goes to its job; what is typed survives a closed app, a lock and another person's sign-in; a photo keeps the place of its press; an answer keeps its own time; no change is sent twice.
- One main button on every screen, and `nextWork()` never offers what the office would refuse for a reason the phone can see.
- Every serious press asks first: visit done, step done, submit, send, clear, remove, check out, sign out.
- With no signal, everything opens and says what is kept; no sentence claims that something was sent before it was.
- Right in light, dark, both with higher contrast, with text at twice its size, and by a screen reader's names; colour alone carries no meaning; the choice of theme holds before sign-in.
- No Aadhaar number, whole phone number, coordinate, cost or code on a screen; the app's words pass `pnpm copy-lint`.
- Nothing of the drawing is copied as data, and every difference from it is named with its reason.

**Choices of this brief for the lead, beside those marked above:** no typeface of our own; Your other jobs stays on Today; Settings keeps four things that are not drawn; the borewell is a picture beside the boxes and is never typed into.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-field <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-field blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 13: early check

Built in the cloud worktree `/home/user/shakti-wt/vs-field` on `feat/vs-field`, from `origin/fix/fu-phone-signout`. Opus 5.6 at high. Skills loaded: `vercel-react-native-skills`, `vercel-composition-patterns`. It holds points 1, 2, 3, 5 and 7 and `nextWork()`. No server code, no migration, no package, no hosted service. Points 8 to 12, the rest of points 4 and 6, and the journeys of the job wait for the lead's answer.

**Built** (`apps/field`)
- **Point 1, the parts:** `src/components`, one file each, with `ui.ts` as their index: `page` (`Page`, `Actions`, `Door`, and `Screen` for the screens not rebuilt yet), `overlay`, `question`, `more-sheet`, `band` (`Band`, `Notice`), `section`, `facts`, `state-label`, `rows` (`OpenRow`, `ActionRow`), `empty-state`, `bones`, `choice` (`Choice` moved out of `check-in-screen.tsx`, `ChoiceGroup`, `Tick`), `field` (`Field`, `PasswordField`), `button` (with `missing`), `icon`, `logo`, `day-line`, `text-size`. `src/dates.ts` is the one way to write a day and an hour; the screens not rebuilt yet still write theirs the old way.
- **Icons:** 23 icons and the logo's two halves in `assets/icons`, 75 PNG files at three densities, 60,895 bytes in all, drawn from the shapes the kit's table names.
- **Point 2, the look:** `src/theme.tsx`, `src/look-store.ts` (kept on the phone in `expo-sqlite/kv-store`, installed already, and read before the first screen draws), `src/screens/look-panel.tsx`, shown in Settings.
- **Point 3, the bar:** `src/components/bar.tsx`, `src/navigation/tab-bar.tsx`, `app/_layout.tsx`. It goes while the camera is open, while the customer signs and while the keyboard is up, for that screen only.
- **Point 5, the way in:** sign in, choose, confirm and type the PIN, the code asked again, Update the app.
- **Point 7, Today:** `src/jobs/today-screen.tsx`, `src/jobs/names.ts`, `src/jobs/open-work.ts`, `app/index.tsx`.
- **`nextWork()`:** `src/jobs/next-work.ts`.
- **Documents:** `phase4.md` §8.4's line on Today, and its line on where the app's colours come from; `vs-field-2.md` holds part two whole.

**The pictures** are 20 sheets, the largest 170 KB. They were for the lead's look only and are out of the tree; the links open them at the commit that held them. Each shows light, dark, both with higher contrast and text at twice its size, with the drawing beside it where the drawing has that page; every record in them is invented.
- Today: [today-looks](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/today-looks.png), [today-large-text](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/today-large-text.png), [today-no-signal](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/today-no-signal.png), [today-no-visits](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/today-no-visits.png), [today-reading](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/today-reading.png)
- The way in: [way-in-sign-in](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-sign-in.png), [way-in-pin](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-pin.png), [way-in-choose-pin](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-choose-pin.png), [way-in-code](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-code.png), [way-in-update](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-update.png), [way-in-no-signal](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/way-in-no-signal.png)
- The parts, with the bar under each: [parts-page-band-rows](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-page-band-rows.png), [parts-boxes-choices](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-boxes-choices.png), [parts-states-messages](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-states-messages.png), [parts-more](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-more.png), [parts-question](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-question.png), [parts-serious-question](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-serious-question.png), [parts-ends](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/parts-ends.png), [large-text-ends](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/large-text-ends.png), [look-chooser](https://github.com/techaust/shakti_prime/blob/b2b1de7357428202b71c890a631bbe4a852551ff/docs/14-reviews/2026-12-vs-field/look-chooser.png)

**How they were made:** a stand-in outside the repository (scratch, `pic/`) bundles the app's own screens and parts with esbuild, puts plain HTML elements in place of React Native's, compiles the class names from `tailwind.config.js`, and feeds the screens invented records through the real `useJobRecords`. One script draws every look in the installed Chromium at 360 by 780, and the drawing's pages in the same browser. The script also names any text cut or off the screen and any button under 44 px: it named none on its last run. I opened all 20 sheets, and mended an hour broken over two lines, a date broken at its hyphens, "Directions" broken beside More, the gaps in the day's line, the count over the bar's edge and the PIN's small dots.

**What a browser cannot show:** it is not a phone. The font is Inter, not the phone's own; the room for the phone's bars is a fixed 28 and 20 px; there is no keyboard, TalkBack, camera, fingerprint, sunlight or Android's Back, and `Modal`, `KeyboardAvoidingView`, the status bar and the launch window are stand-ins. None of these has been tried on a phone. Not drawn: confirming the PIN (the same screen as choosing it, with other words), and no signal for the PIN and Update the app, which look the same without it; the parts have no look of their own with no signal beyond Today's strip.

**What still differs from the drawing, and why**
- The bar has a line over the place the person is in and heavier letters: colour alone must not say it. The icons are the kit's for Today and Check in, where the drawing has another calendar and a map pin.
- Sizes are the tokens': the title 24 px for 22, and their corners. Outlines of buttons use `border-strong`, darker than drawn. In higher contrast the sun is the token's darker one. What lies behind a question fades to the page's colour, as in the web kit, where the drawing darkens it.
- Today does not say "Checked in at 09:12": the phone reads no check-in until part two. It names no pump size (point 17). It adds Your other jobs, as the brief asks, and the manager's name before the reason.
- The PIN screen does not name the person: the session does not give the name while it is locked, and `src/auth` is not this slice's. It has no "Sign in with email", because `fu-phone-signout` built none; the sentence there says only what is true, that five wrong PINs sign the phone out.
- "Forgot your password?" is a link of its own, as point 5 asks, where the drawing has a sentence. The reading sentence promises "a few minutes", not one.
- In Settings only the choice of look is new; the rest of that screen is not drawn yet.

**Tests:** 44 suites, 481 tests; 38 and 300 before. New: `next-work.test.ts` 36, `parts.test.tsx` and `tab-bar.test.tsx` 30, `today-screen.test.tsx`, `theme.test.tsx` (every pair of colours in the four looks; the look kept across a restart), `dates.test.ts`, and two cases in `screens.test.tsx`. `class-names.test.ts` also fails now on anything pressable under 44 px. `session-random.test.ts` and its seeds are untouched and pass.

**Existing tests changed, where the look changed what they read** (none removed, none skipped)
- `src/test/open-app.tsx`, `sign-out-app.test.tsx` and `screens.test.tsx` (two unlock tests): no press of Continue after the fourth digit; "PIN too short" is now reached by the keyboard's own key.
- `open-app.tsx`, `job-routes.test.tsx` (three places) and `unsaved-work.test.tsx` (two): they wait for "Your other jobs", since the heading "Today's visits" is no longer on the screen.
- `job-screens.test.tsx`: the day is found by its label; a visit reads "Survey, Kishangarh" with the customer under it, so the customer with the village appears once and not twice; the job is opened by its button's name and not as the first button of the page.

**Checks** (each on the whole of what it covers, the first three through the lock)

| Check | Exit | Summary |
|---|---|---|
| `pnpm --filter @shakti/field test` | 0 | 44 suites, 481 tests passed |
| `pnpm --filter @shakti/field typecheck` | 0 | |
| `pnpm lint` | 0 | whole repository |
| `pnpm format:check` | 0 | |
| `pnpm copy-lint` | 0 | clean |
| `check-doc-links.py` | 1 | one orphan, the run file of `vs-kit`, there before this slice; every link of this slice holds |
| `expo export --platform android` | 1 | see the first item under Uncertain; 0 with one line of set-up added outside the repository |

Not run: the security suite (no server code; the slot's Postgres is stopped) and the whole repository's typecheck (only `apps/field` changed). No list or search reads a database here, so there is no `EXPLAIN`.

**Assumptions, for the lead to accept or turn**
- `nextWork()` is stricter than the brief twice: a step is not offered as done while a visit for it is still ahead, nor the material's step before anything has left the store.
- On Today, Directions is the main button until the visit starts; then Open the job is, with Directions beside it. The drawing leaves Directions out at that hour; the brief names it always the main one.
- From 1.3 times the text the foot's buttons stand one above the other, and from 1.6 they go under the title. The bar's words stop at 1.25 times, titles at 1.6.
- A date carries an unseen joiner after each hyphen, so that a line never breaks inside it.
- `unlock.submit` is unused in the catalogue and left there, since the list is append-only.

**Uncertain**
- Metro cannot bundle the app from this install: `react-native-css-interop/jsx-runtime`, which NativeWind's Babel preset writes into every file, is not where `apps/field` can find it. The file it stops on, `app/expenses.tsx`, is not one I changed, and the fault is there without this slice: the seat ran `expo export --platform android` on the merge line itself (`513e914b8`, `main` to #470 with the line) and it stops the same way, on `app/check-in.tsx`. So a release build of the field app would fail today, and CI runs `assembleDebug` only (`ci.yml:671`). It needs a slice or a package line of its own (for the lead). With pnpm's hidden folder added to Metro's paths by a file outside the repository, the bundle is made, with every icon. A development build of CI may not show it, because it does not bundle the code.
- Until the code runs, the launch window follows the phone's light or dark and not the choice made in the app, so a phone in light with the app set to dark may open with a light moment.
- The rule that no question stands above the authenticator code is tested on the part, not yet in the whole app: no screen asks a question until point 8.

### 24-12-2026, the lead: do not take `main` in until told

`fu-phone-signout` waits for the owner's label, because it changes `apps/field/src/test/setup.ts`. It was taken out of the merge line by a revert, so a merge of `main` would take its code out of this branch as well. Build on what the branch holds. Take in `origin/fix/fu-phone-signout` when the lead says so, and `main` after it.

### 24-12-2026, the lead: the way to today's `main`

`origin/fix/fu-phone-signout` holds today's `main` (pull request 472 in it) with the phone's code put back, and waits for the owner's label as pull request 473. Take that branch in now, by one merge commit, never `main` itself before 473 has merged. After the merge check that `apps/field/src/auth/signed-out-work.ts` and the rest of that slice are there, and that your own changes to its files stand.

### 23-12-2026, seat 13: done

Built in the cloud worktree `/home/user/shakti-wt/vs-field` on `feat/vs-field`. Opus 5.6 at high. Skills loaded: `vercel-react-native-skills`, `vercel-composition-patterns`. Part one is whole: points 1 to 12. No server code, no migration, no package, no hosted service.

**What the branch stands on.** `origin/fix/fu-phone-signout` at `bcc45baf0` is merged in by one merge commit (`f422873d5`), as the lead's note asks, and with it `main` to pull request 472. `main` itself was not merged. After the merge every file of that slice is there, `src/auth/signed-out-work.ts` among them, and `apps/field` is byte for byte what it was before, so this slice's changes to its files stand. Pull request 473 was still open when I looked. The coordinator's last message, which knew the lead's first note only, asked that neither be taken in before the lead's word; the lead's second note is that word for the sign-out branch, and the merge was already pushed. `main` waits for the lead.

**Built since the early check** (`apps/field`)
- **Point 8, the job:** `src/jobs/job-screen.tsx`, `job-line.ts`, `work-row.tsx`, `src/components/step-line.tsx`. The band and the main button both come from `nextWork()`; the steps are a line with the open step's own work under it; the rest is under More.
- **Point 9, the camera:** `src/capture/device.tsx`, one part for the survey, checklists, material, check-in and bills. The place is taken at the press, and Cancel is off while a photo is being kept.
- **Point 10, the survey:** `survey-screen.tsx`, `survey-answers.ts`, `well-picture.tsx`.
- **Point 11, checklists:** `checklist-screen.tsx`, `checklist-answers.ts`.
- **Point 12, material and the signature:** `material-screen.tsx` (two presses kept), `signature-screen.tsx`, `signature-pad.tsx`, `signed.ts`.
- **Points 4 and 6:** Back and large text on every page of a job (`work-page.tsx`, `src/components/text-size.ts`); `settings-screen.tsx` and `office-panel.tsx`.
- **From the lead's look:** a section says a count only where it is news (photos taken), never of its own rows.
- **Gone, each replaced by a part above:** `src/components/ui.tsx`, `src/jobs/parts.tsx`, `src/push/alerts-panel.tsx`, `src/sync/sync-status-panel.tsx`, `src/uploads/upload-panel.tsx`.
- **`src/sync/engine.ts`, two lines:** `resolve()` forgets the "signed" mark of a signature the person removes, and the emptying at a sign-out forgets the signers' names kept on the phone. The second is one line beyond `resolve()`; how the engine sends is untouched.
- **Documents:** `phase4.md` §8.4, the lines on the survey, checklists and drafts.

**The pictures,** 43 sheets of invented records, the largest 174 KB. They were made as at the early check, are out of the tree, and open at commit `eacbeaaa0`. I opened every one.
- The job: [job-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-looks.png), [job-large-text](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-large-text.png), [job-next-work-1](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-next-work-1.png), [job-next-work-2](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-next-work-2.png), [job-more-and-question](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-more-and-question.png), [job-empty-and-reading](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/job-empty-and-reading.png)
- The camera: [camera](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/camera.png)
- The survey: [survey-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/survey-looks.png), [survey-further-down](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/survey-further-down.png), [survey-ask-and-read](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/survey-ask-and-read.png), [survey-large-text](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/survey-large-text.png)
- The checklist: [checklist-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/checklist-looks.png), [checklist-errors-and-back](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/checklist-errors-and-back.png), [checklist-ask-and-read](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/checklist-ask-and-read.png), [checklist-large-text](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/checklist-large-text.png)
- Material: [material-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/material-looks.png), [material-photo-and-arrived](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/material-photo-and-arrived.png)
- The signature: [signature-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/signature-looks.png), [signature-missing-and-signed](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/signature-missing-and-signed.png), [signature-large-text](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/signature-large-text.png)
- Settings: [settings-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/settings-looks.png), [settings-no-signal-and-sign-out](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/settings-no-signal-and-sign-out.png), [look-chooser](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/look-chooser.png)
- Today, taken again: [today-looks](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/today-looks.png), [today-large-text](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/today-large-text.png), [today-no-signal](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/today-no-signal.png), [today-no-visits](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/today-no-visits.png), [today-reading](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/today-reading.png)
- The way in, taken again: [way-in-sign-in](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-sign-in.png), [way-in-choose-pin](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-choose-pin.png), [way-in-pin](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-pin.png), [way-in-code](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-code.png), [code-asks-to-sign-out](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/code-asks-to-sign-out.png), [way-in-update](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-update.png), [way-in-no-signal](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/way-in-no-signal.png)
- The parts, taken again: [parts-page-band-rows](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-page-band-rows.png), [parts-boxes-choices](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-boxes-choices.png), [parts-states-messages](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-states-messages.png), [parts-more](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-more.png), [parts-question](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-question.png), [parts-serious-question](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-serious-question.png), [parts-ends](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/parts-ends.png), [large-text-ends](https://github.com/techaust/shakti_prime/blob/eacbeaaa0eda4b8de900537aaa86e2483c05570c/docs/14-reviews/2026-12-vs-field/large-text-ends.png)

**The score,** each screen on the ten points of `visual-build.md`. Points 6 and 7 have no score, because no session can check them here.

| Screen | 1 parts | 2 layout | 3 actions | 4 way back | 5 words, states | 6 axe | 7 weight | 8 journey, pictures | 9 the drawing | 10 critique |
|---|---|---|---|---|---|---|---|---|---|---|
| Sign in | 10 | 10 | 10 | 10 | 9 | not checked | not checked | 9 | 10 | 9 |
| Choose and confirm a PIN | 10 | 10 | 10 | 10 | 9 | not checked | not checked | 8 | not drawn | 9 |
| Type the PIN | 10 | 10 | 10 | 8 | 10 | not checked | not checked | 9 | 9 | 8 |
| Authenticator code | 10 | 10 | 8 | 10 | 10 | not checked | not checked | 10 | not drawn | 8 |
| Update the app | 10 | 10 | 10 | 10 | 10 | not checked | not checked | 8 | not drawn | 9 |
| Today | 9 | 10 | 10 | 10 | 10 | not checked | not checked | 10 | 9 | 9 |
| Settings | 10 | 10 | 9 | 10 | 9 | not checked | not checked | 9 | 9 | 9 |
| The job | 9 | 10 | 10 | 10 | 10 | not checked | not checked | 10 | 8 | 9 |
| Camera | 9 | 9 | 10 | 10 | 9 | not checked | not checked | 8 | 9 | 9 |
| Survey | 8 | 10 | 10 | 10 | 10 | not checked | not checked | 10 | 8 | 9 |
| Checklist | 10 | 10 | 10 | 10 | 10 | not checked | not checked | 10 | 8 | 9 |
| Material | 10 | 10 | 9 | 10 | 9 | not checked | not checked | 9 | 8 | 9 |
| Signature | 9 | 10 | 9 | 10 | 10 | not checked | not checked | 9 | 8 | 9 |

What a 10 rests on:
- **1:** the screen uses the parts of `src/components` only, and `class-names.test.ts` refuses a class or spacing outside the theme.
- **2:** a page of a job is `WorkPage`, the ways in are `Door`, the rest is `Page`.
- **3:** the actions stand at the foot, a test counts the main button, and each serious press has a test of its question.
- **4:** a test walks the way back.
- **5:** the words pass the copy lint, and the empty, reading and failed states the screen has are in the sheets.
- **8:** a journey through the real router, and every look opened.
- **9:** no difference but those the brief itself asks for.

What keeps each one from 10:
- **Sign in.** 5: "Signing in" is tested, not drawn. 8: the link is tested to the website's address, not through the website. 10: at twice the text the main button is under the first screen.
- **Choose and confirm a PIN.** 5 and 8: confirming is tested, not drawn; it is the same screen with other words. 10: at twice the text the sentence fills the screen before the box.
- **Type the PIN.** 4 and 10: a person who forgot it has no button to sign in by email, and gets there only by five wrong tries. It needs `src/auth`, which is not this slice's. 8: a wrong PIN is drawn in one look only. 9: it does not name the person, for the same reason.
- **Authenticator code.** 3 and 10: Continue is pale and silent until six digits are typed, where point 1 has a button say what is missing. A test of `sr1-sessions-lockout` ("keeps Continue off until the box holds six digits") holds it so, and I did not change that test. It is the lead's to turn.
- **Update the app.** 8: tested as a screen, with no journey. 10: the two version numbers help the office more than the person.
- **Today.** 1: the day line has a few measures of its own (its dots and line). 9: no "Checked in at", no pump size. 10: one long reason in "Waits for you" pushes the jobs under it far down.
- **Settings.** 3: Send now and Sign out stand in the page, as drawn, not at the foot. 5: the Alerts line is tested, not drawn. 8: Send now and Sign out have journeys, Turn on alerts a test of its part. 9: no role after the name, which the phone does not have. 10: the choice of look takes the first screen, before the work at the office.
- **The job.** 1: the step line has measures of its own. 9: the most differences of all, listed below. 10: a state stands under its row, which makes the open step tall.
- **Camera.** 1 and 2: the shutter and the dark page are its own, needed once in the app. 5: "could not be kept" is tested, not drawn. 8: no real camera has been tried. 10: the preview is a stand-in, so its shape on a real phone is not seen.
- **Survey.** 1: the well is a picture made of plain views with its own measures. 9: missing answers show in the whole form. 10: nine answers and photos are a long page at twice the text.
- **Checklist.** 9: earlier answers stay as filled boxes. 10: the office's reason does not lead to the item it means, because the office gives one reason for the whole check.
- **Material.** 3: with two deliveries on the way, the second one's button stands in the page. 5: a refused arrival is tested, not drawn. 8: the journey is the route test's, not a whole day. 9: two presses. 10: the photo and the record stand apart from the list of what came.
- **Signature.** 1: the pad draws its own line. 3: at twice the text Save stands above the pad, as every main button does there. 8: drawn with a made-up line, not a finger. 9: no "Cannot sign with a finger". 10: in dark, the signed picture is a white card, since the file is.

Not checked by anything here: sunlight, TalkBack, the camera, the keyboard over the foot, Android's own Back, focus order, axe, `js-budget` and Lighthouse. For point 6 there are tests of the contrast of every colour pair in the four looks, a name on everything pressed or typed in, 44 px, and text at 1, 1.3 and 2 on each page of a job.

**What differs from the drawing, and why** (beside the early check's list)
- The job: the project's number stands where the pump's size is drawn (point 17). "What is left over" is absent (point 18). The site is Place, Map point, Project manager and Customer's phone, not one address. A state stands under its row, because beside it the names broke on a 360 px screen. The main labels are shorter ("Correct it", "Record arrival", "Take signature") so that three buttons fit, and More is on every job. "The checklist was sent back" names the step and not the manager: the record does not say who decided. When a delivery left the store stands in the band, not under its step.
- The survey: one sentence more, on what is kept; the heading "The well"; "metres" for "m". Submitted too early, it goes to the first missing answer in the whole form, as point 10 asks, where the drawing shows only the missing ones.
- The checklist: every item stays as a filled box, where the drawing has "Kept from last time". A photo has its name, its hour, its state and Remove. No lines between items.
- Material: vehicle and driver are both shown; the amount stands at the right of its item.
- The camera: no metres, a line on what to show, and the photo to look at before it is used.
- The signature: the sentence names the company and the project's number, not the pump. After signing, the page itself says who and when.

**Tests:** 50 suites, 552 tests; 44 and 481 at the early check, 38 and 300 before the slice. New since then:
- `job-journeys.test.tsx` 7: the day with no signal; the survey half done, locked and opened again; a checklist sent back and corrected; the signature; the phone's Back from a sheet, a question, the work and the job; the authenticator code over an open question on the real job screen, which is put away and comes back; the look across a restart and a sign-out.
- `job-pages.test.tsx` 32: what the job offers in twelve states, among them that a step or a visit the office would refuse is never offered; six pages at 1, 1.3 and 2 times the text, with their names, one main button, and no coordinate, whole phone number or id.
- `answers.test.ts` 19, `camera.test.tsx` 5, `office-panel.test.tsx` 5, `job-line.test.ts` 3.

`session-random.test.ts` and its seeds are untouched.

**Existing tests changed, where the brief changed the step or the words** (none removed, none skipped)
- `job-screens.test.tsx`: visit done, the checklist and the signature are reached under More, and visit done asks; a survey is handed over by leaving it, not by Save; a wrong number says so under its box; "counts as a site photo" is a tick; each checklist item has its own error, and sending asks; the place of a photo is read from the phone's store, since no screen shows it; seven answers are named as missing; the signed view; numbers with their unseen joiners.
- `job-routes.test.tsx`: work is opened by its row or More; Back closes the camera first and waits while a photo is kept; "Use this photo"; removing asks; Send now is in Settings; the question before signing out names what is not saved; numbers with their joiners.
- `unsaved-work.test.tsx`: leaving the survey in place of Save, and the store read in place of the sentence "not saved"; submitting asks.
- `screens.test.tsx`: Sign out on the code screen asks first, and one case also stays signed in.
- `sign-out-app.test.tsx` and `tab-bar.test.tsx`: the question's button is "Sign out now".
- `today-screen.test.tsx` "Sent back:", and `next-work.test.ts` a signature's state.
- Test helpers: `fake-capture.tsx` presses "Use this photo"; `open-app.tsx` can wake the app and draw a line; `setup.ts` has stand-ins for the phone's small store and the system's background, from the early check.

**Checks,** on the final code

| Check | Exit | Summary |
|---|---|---|
| `pnpm --filter @shakti/field test` | 0 | 50 suites, 552 tests passed |
| `pnpm --filter @shakti/field typecheck` | 0 | |
| `pnpm typecheck` | 0 | whole repository, 12 of 12 |
| `pnpm lint` | 0 | whole repository |
| `pnpm format:check` | 0 | |
| `pnpm copy-lint` | 0 | clean |
| `pnpm --filter @shakti/contracts test` | 0 | 33 files, 382 tests; not touched by the slice, run for the merge |
| `pnpm --filter @shakti/ui test` | 0 | 21 files, 253 tests; the same |
| `check-doc-links.py` | 1 | one orphan, the run file of `vs-kit`, there before this slice; every link of this slice holds |

Not run: the security suite, since the slice has no server code and the slot's Postgres is stopped; `pnpm build` and `js-budget`, since `apps/web` is not this slice's. What came with the merge (`apps/web`, `packages/ui`, `packages/contracts`) was checked by its own slices; here it passed the typecheck and the lint. No list or search reads a database here, so there is no `EXPLAIN`.

**Assumptions, for the lead to accept or turn**
- A job's Directions stands beside the main button, is the main one while the job waits, and is under More when a visit or a step is to be marked done.
- An answer out of its range stays as typed with an error and is not handed over. Remarks the office already holds cannot be emptied: the box says so.
- Before the first answer of a survey, the photos ask for one answer, since a photo needs a survey to belong to.
- Earlier answers of a checklist are filled in only where the checklist is the same version, and photos only where this person sent them.
- That a customer has signed is remembered on the phone until the office's record comes; the signer's name goes at sign-out.
- The code screen's Sign out asks too, as every sign-out does.
- After a lock the app opens on Today, as before.
- New button labels are at most 24 characters, checked by hand: the button list of the copy lint is outside this slice.
- Old words no longer used stay in the catalogue, since the list is append-only: 69 of them, `survey.save`, `jobs.surveyButton` and `unlock.submit` among them.

**Uncertain**
- Metro still cannot bundle the app from this install, with or without this slice (see the early check). It is left to the lead.
- jest prints that a worker did not exit by itself at the end of the whole suite, on some runs. No test file added by this slice causes it alone, and I did not look for its cause further.
- On a phone set to light with the app set to dark, the launch window may still show light for a moment.
- Nothing here has been tried on a phone.

### 24-12-2026, seat 13: fixes

The one fix round, built in the cloud worktree `/home/user/shakti-wt/vs-field`, Opus 5.6 at high. All fourteen findings of seat 2's review are closed, with the lead's answers to 2 and 14, and one more fault found on the way. No server code, no migration, no package, nothing hosted, and neither `main` nor another branch taken in.

"Seen to fail" means that the named test was run against the code before the fix, or with the fix taken out, and failed there.

| # | What changed (`apps/field`) | Its test, and what was seen |
|---|---|---|
| 1 | `app/job/[id].tsx` gives each job a page of its own. `src/components/overlay.tsx` closes a question or a sheet when its screen is left, which it learns from the new `src/navigation/shown.ts`, given by `tab-bar.tsx` | `job-routes.test.tsx`, "what is open when an alert opens another job": eleven ways in (step done, visit done, More, checklist sent, a checklist's photo off, survey submitted, a survey's photo off, a delivery's photo off, signature cleared, signature again, sign out). Without the key three failed, without the closing the other eight. "keeps a camera to the job it was opened for", for the survey and the checklist: both failed with the keys of those two screens taken out; the keys were there already. The delivery's camera has the older test beside them |
| 2 | `src/jobs/next-work.ts`, `job-screen.tsx`, `today-screen.tsx`: a visit whose day has passed and is not marked done is the next work. The job's band and main button name its day; Today has it under "Waits for you", which stands first on a day with no visit | `next-work.test.ts` (8 cases), `job-pages.test.tsx` (2), `today-screen.test.tsx` (2): 9 failed on the old code. Its place above "No visits today" was seen to fail by itself |
| 3 | `src/components/facts.tsx`: a long name gives way, and the value keeps its line, up to 60 % of it | `parts.test.tsx`, "a fact with a long name": failed |
| 4 | `src/capture/device.tsx`: the note and the line on the place grow 1.3 times at most | `camera.test.tsx`, "says what the photo is of": failed. Measured at 320 by 568 and twice the text: the picture is 129 px high, 23 before |
| 5 | `overlay.tsx`: a question keeps clear of the buttons at the phone's foot | `parts.test.tsx`, "keeps clear of the phone's own buttons at the foot, once: middle": failed. The same test for a sheet passes before and after, since a sheet was right. Measured: the last button ends at 531 of 548 px, 551 before |
| 6 | `src/jobs/survey-screen.tsx`: the earlier job's survey is handed over when another job's takes its place | `unsaved-work.test.tsx`, "is handed over when another job's survey takes the place of this one": failed |
| 7 | `src/jobs/signature-screen.tsx`: a new signature begun and left goes back to the one that is kept | `job-routes.test.tsx`, "shows the signature that is kept when a new one was begun and left": failed |
| 8 | `overlay.tsx`: the ground is no button to a screen reader | `parts.test.tsx`, "is read from its title": failed |
| 9 | `messages/en.json`: the code page names the unfinished form and its 30 days | `screens.test.tsx`, "signs the phone out from the code screen": failed |
| 10 | `src/components/button.tsx`, `page.tsx`: the buttons of the foot fill the height of their row | `parts.test.tsx`, "makes the buttons of the foot as high as each other": failed. Measured at 320 px on four jobs: 60 and 60 px, 60 and 44 before |
| 11 | `src/components/bar.tsx`: under 340 px the bar's words do not grow. `src/jobs/well-picture.tsx`: the well stands at 52 % and its words nearer to it | `parts.test.tsx`, "on a phone 320 wide its words grow 1 times at most" and "has room for its words on a phone 320 wide": both failed. Measured: no word of either is cut at 320 or 360 px |
| 12 | `day-line.tsx`, `src/uploads/photo-tiles.tsx`, `today-screen.tsx`: the hour and the photo's name are read once, and lines are joined with one stop | `parts.test.tsx`, "says its hour once"; `job-screens.test.tsx`, the Survey screen; `today-screen.test.tsx`, "stands in its hours": all failed. I found nothing read twice at "the tick" and changed nothing there |
| 13 | Closed by the same lines of `overlay.tsx` as 1 | the checklist, survey, delivery, signature and sign-out rows of 1's test |
| 14 | `src/jobs/job-line.ts`, `canSign()`: the signature is offered from the handover step on, and before it only when the office asked | `job-line.test.ts`, "offers the signature once the job is at its handover, or the office booked it before": failed |

**One more fault, found by 1's test.** After signing with no signal, the job still said "Take signature" and "Not signed yet" on going back, because the signature is written after the job was last read. `src/jobs/job-records.ts` reads again when the page comes back into sight. The "step done" row of 1's test failed before it.

**How the office asks for a signature.** The phone knows of no request as such: no record and no alert carries one. The nearest thing is a visit booked for the handover step: a visit names its step (`packages/contracts/src/projects/schedule.ts:72`) and the phone receives it (`packages/contracts/src/api/sync-records.ts:182`). So a visit booked for the handover and not yet done counts as asked for. A signature already taken stays there to be read. The command itself is unchanged, and the office would still take an earlier one.

**For part two, at its merge.** One file of its area is changed: `src/capture/device.tsx`, two lines of text (finding 4), with one assertion in `src/capture/camera.test.tsx`. `check-in-screen`, `expenses-screen`, `conflicts-screen` and `src/sync` needed nothing for finding 1: the cameras of the first two keep their own place and spend, and the third asks no question. A new test, "keeps a check-in's camera to its place, and a claim's to its spend", holds that; it passes before and after, so it was not seen to fail. Any question part two adds through `Overlay` closes by itself when its screen is left.

**The pictures,** 11 sheets of invented records, the largest 160 KB, at commit `bfc8059f6` and out of the tree since. I opened every one beside the drawing.
- Finding 2: [fixes-01-today-a-visit-left-open](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-01-today-a-visit-left-open.png), [fixes-02-today-a-visit-left-open-large](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-02-today-a-visit-left-open-large.png), [fixes-03-job-a-visit-left-open](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-03-job-a-visit-left-open.png), [fixes-04-job-a-visit-left-open-large](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-04-job-a-visit-left-open-large.png)
- Findings 3 to 5: [fixes-05-checklist-long-names](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-05-checklist-long-names.png), [fixes-06-camera](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-06-camera.png), [fixes-07-questions-small-phone](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-07-questions-small-phone.png)
- Findings 9 to 11 and 14: [fixes-08-foot-and-bar-small-phone](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-08-foot-and-bar-small-phone.png), [fixes-09-the-well-small-phone](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-09-the-well-small-phone.png), [fixes-10-more-without-the-signature](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-10-more-without-the-signature.png), [fixes-11-code-page-question](https://github.com/techaust/shakti_prime/blob/bfc8059f6e73a83904ac68e3bc403d3b762f032a/docs/14-reviews/2026-12-vs-field/fixes-11-code-page-question.png)

They were made as before: the real screens drawn in Chromium, in Inter, with a stand-in for the phone's own parts. No word is cut and no target is under 44 px at 360 by 780 and 320 by 568. The drawing has no visit left open from another day, so 01 and 03 stand beside its nearest pages.

**Decisions to accept or turn**
- On a job with a passed visit, work still to do of the open step or of that visit comes first, and the band says the visit is not marked done. Marking it is the main button once that visit's own work is over and no visit is booked for today.
- 3: 60 % for the value where the review said half, so that an address beside a short name does not break more than it did.
- 4: the note is capped, not left out, since it says what to photograph.
- 6: handed over when another job's survey takes its place, not whenever the screen goes. The review's own line broke 8 tests of `fu-field-jobs`, which promise that a form kept at a lock or a sign-out stays unsent.
- `phase4.md` §8.4: two lines, on what waits for the person and on when the signature is offered.

**Existing tests changed** (none removed, none skipped, no assertion of a fix slice made weaker)
- `job-line.test.ts`: More no longer lists the signature at the installation, as answer 14 asks.
- `job-screens.test.tsx` and the job of `job-routes.test.tsx`: a visit for the handover is booked, so that the signature is on offer; in the first it is opened from its row, not from More.
- `today-screen.test.tsx`: two spoken lines lose their second stop.
- `parts.test.tsx`, `camera.test.tsx`, `screens.test.tsx`: assertions added.

**Checks,** on the final code

| Check | Exit | Summary |
|---|---|---|
| `pnpm --filter @shakti/field test` | 0 | 50 suites, 591 tests passed (552 before) |
| `pnpm --filter @shakti/field typecheck` | 0 | |
| `pnpm typecheck` | 0 | 12 of 12, eleven of them from Turbo's cache, the field app run |
| `pnpm exec eslint apps/field --max-warnings 0` | 0 | the only code folder touched |
| `pnpm format:check` | 0 | |
| `pnpm copy-lint` | 0 | clean |
| `check-doc-links.py` | 1 | one orphan, the run file of `vs-kit`, there before this slice; every link of this slice holds |

**Not run:** the security suite and `EXPLAIN` (no server code; the slot's Postgres is stopped), `pnpm build`, `js-budget`, the web's journeys, the whole-repository lint, the native build, Metro's bundle, and anything on a real phone.

**Scores that moved,** by my own count, for the reviewer to confirm; the rest stand as in the review.

| Screen | 2 | 3 | 4 | 5 | 8 | 10 | What still keeps it from ten |
|---|---|---|---|---|---|---|---|
| Today | 10 | 10 | 10 | 10 | 10 | 9 | a long reason pushes the jobs far down |
| The job | 10 | 10 | 10 | 10 | 10 | 9 | a state under its row makes the open step tall |
| Camera | 9 | 10 | 10 | 10 | 8 | 9 | no real camera |
| Survey | 10 | 10 | 10 | 10 | 10 | 9 | a long page at twice the text |
| Checklist | 10 | 10 | 10 | 10 | 10 | 9 | the office's reason does not lead to its item |
| Authenticator code | 10 | 8 | 10 | 10 | 10 | 8 | Continue is silent until six digits |
| Signature | 10 | 9 | 10 | 10 | 9 | 9 | drawn with a made-up line, not a finger |

**Uncertain**
- What TalkBack really says (8 and 12), and whether Android closes a question's window with its page (13), only a phone can show. The tests show the tree.
- The well's test counts with the width of the words in Inter; the phone's own font may differ by a few pixels, and 8 px are left at 320.
- The slice still needs the owner's `checks-ok`, for the two stand-ins in `apps/field/src/test/setup.ts`; this round did not touch that file.

## Review

### 23-12-2026, seat 2, lane 764

**One high finding holds the merge: the first in the table, whose fix is one line and a test.** The rest are three medium and ten low. The field app's whole suite passed here: 50 suites, 552 tests.

The pictures are my own: the real app under the real router with an invented office, written out as plain HTML and drawn in Chromium. There were 43 states at 1, 1.3 and 2 times the text, at 360 by 780 and 320 by 568, each measured by a script for words past the edge and for targets under 44 px. I opened a selection that covers every page, both sizes and the four looks between them, not every state in every look. The font is Inter, not the phone's own, so a line may break elsewhere on a phone. Nothing below rests on the stand-in alone.

| # | Severity | Shown by | Where | What a person meets | Smallest fix |
|---|---|---|---|---|---|
| 1 | high, confirmed | a run | `app/job/[id].tsx:10`; `job-screen.tsx` (`asked`, `confirm()`) | "Mark Handover done?" is open on job A, and the person taps an alert of job B. The page becomes job B, the question stays, and "Mark it done" records `projects.milestone.complete` for **job B**. The wrong job's step is done, and only the office can open it again. A visit's question goes the same way, by reading: A's visit with B's company. The router keeps one job screen for all jobs, and it is the only page of a job without a `key` | `key={id}` on `<JobScreen>`. In a scratch copy the question then went away with job A and nothing was recorded; the journeys and the route tests still passed. Add this order as a test |
| 2 | medium, confirmed | a run and a picture | `next-work.ts`, the choice of `visit` | Yesterday's visit was never marked done. A PM Surya Ghar job says "Nothing for you to do now. The office books the next visit", right above "Survey, 22-12-2026, Not started". Its main button is Directions, and Today says "No visits today". The office still takes the visit; the way to mark it is in More only. A job with steps still offers its step's work, but not the visit | when today has none, take the oldest visit that has begun and is not done; the two answers below it then hold |
| 3 | medium, confirmed | a picture | `components/facts.tsx`, `Fact` | On a checklist that was sent, at the usual text, a long item ("Depth the pump hangs at, from the top of the casing") takes the whole line, and its answer, 60, is past the edge of the screen at 360 and 320 px. The labels are the workshop's own, so long ones will come. At 1.3 and more it is right | `shrink` on the label, and `shrink-0` with a greatest width of half the line on the value |
| 4 | medium, confirmed | a picture | `capture/device.tsx`, `FullCamera` | At twice the text on a 320 by 568 phone the note takes the whole page: no preview is left, half the shutter and half of Cancel are under the edge, and the page does not scroll. At 360 by 780 it fits, with a low preview | with `footInPage`, leave the note out, or cap its words at 1.3 |
| 5 | low, confirmed | a picture | `components/overlay.tsx:42` | A question in the middle keeps clear of the phone's top bar, not of the buttons at its foot. On the small phone at twice the text, the last button (Stay signed in, Not yet) ends under them, at the end of the scroll | `paddingBottom: insets.bottom` for both places; one line |
| 6 | low, confirmed | a run | `survey-screen.tsx`, the effects after `flush` | From job B's survey, an alert opens job A's survey directly. What was typed for B stays on the phone, but is not handed over to be sent until B's survey is opened again, though the page says it is "sent when you have signal". Nothing is lost | hand over when the screen goes too: `useEffect(() => () => void latest.current(), [])` |
| 7 | low, confirmed | a run | `signature-screen.tsx:86` | After "Take it again" and "Take a new one", the person goes back without signing. The page then opens on an empty box with no word that a signature is kept, and no way to see it. The kept one is safe | put `again` back to false when the screen is left |
| 8 | low, confirmed by reading | the tree | `components/overlay.tsx` | The dark ground behind a question is a button named Close and comes first, so TalkBack starts at "Close" and not at "Mark this visit done?". In More, Close is read twice | `accessible={false}` and `importantForAccessibility="no"` on the ground; every question and sheet has its own way to close |
| 9 | low, confirmed by reading | the words | `messages/en.json`, `codeAgain.askSignOutWhy` | On the authenticator code page the question says that what is not sent "is sent once you sign in here again". A form half filled is not sent: it is kept for 30 days. Settings names the forms and the 30 days; this page names neither | add the sentence on the 30 days, or read `unsavedWork()` as Settings does |
| 10 | low, confirmed | a picture | `components/page.tsx`, `Actions` | At 320 px the main button's words take two lines ("Open checklist", "Fill in the survey", "Record arrival", "Take signature"). It and More are then taller than Directions beside them | the other button fills the height of its row |
| 11 | low, confirmed | a picture | `components/bar.tsx`; `well-picture.tsx` | At 320 px and twice the text the bar says "Check…" and "To …". At 320 px and any text the well's picture cuts "Outlet" to "Outle"; the box under it has the whole name | a smaller greatest size for the bar's words under 340 px; a smaller `marginLeft` of the outlet's words |
| 12 | low, confirmed by reading | the tree | `day-line.tsx`, `photo-tiles`, the tick | TalkBack reads a visit's hour, then the visit with the hour again; a photo's name, then "Remove" with it again; and "Done at 10:52., SMP" with two stops. Nothing is missing or in a wrong order | hide the hour and the name from it; join the lines without a second stop |
| 13 | low, plausible | a run, not a phone | `components/overlay.tsx` | A question open on a checklist of job A stays in the tree, out of sight, when an alert opens job B. The phone is likely to close its window with the page, which a test cannot show. It could only send A's own checklist | close a question when its screen loses the focus |
| 14 | low, a question for the lead | reading | `job-screen.tsx`, More | "Customer's signature" is in More from the first step on, so a customer can accept work that has not begun. The office takes it | offer it from the last step on, or accept it as it is |

**Nothing is lost.** I tried each way out in a scratch copy, with the real store:

| Way out | What the store holds after |
|---|---|
| The way back | a survey's answers that the office takes are handed over; the slice's own route tests walk it too |
| The phone's Back | sheet, question and camera first, then the work, then the job (the slice's journeys); it waits while a photo is being kept |
| An alert of another job | each job's own answers and photos under it; finding 6 is a delay |
| A lock | the open question is gone and nothing was done; the drafts are there |
| The app killed | three checklist answers with a photo, and a signature's lines and name, are back; another job's pad is empty |
| A session ended by the office | the good answer waits to be sent, the bad one ("x9") stays typed |
| Sign out | named in the question in Settings, and still in the store afterwards; see finding 9 for the code page |

The place of a photo is the one at the press, and stands in the store as it did before the slice. A signature went to its own job each time. The promises of `fu-phone-signout` hold in Settings.

**`nextWork()` against the office** (`move-project.ts`, `schedule-slots.ts`, `app.qc_step_clear`), over 15 made-up jobs beside the slice's own table: a step is offered only when it is the first one open and has no checklist or a signed-off one, a visit only once it has begun, an arrival only while it is on the way and the job is active, and nothing on a job that is on hold, completed or cancelled. I found no press the office would refuse from what the phone knows; it cannot know that a document is missing at the handover, and then the refusal comes in To check. What it leaves out is finding 2.

**The tests that changed: none is weaker,** and none was removed or skipped.

| File | What went | What stands in its place |
|---|---|---|
| `job-screens.test.tsx` | the message "saved"; the place in numbers and "No position" on the page | the outbox after leaving; the place of the photo's own row, `HERE` and `null`. Sending with answers missing now names how many and which. Stronger |
| `job-routes.test.tsx` | "nothing changed"; an empty pad after signing | two surveys handed over, each under its job; no pad at all, and only the open job's draft in the store. Back closes the camera first. Stronger |
| `unsaved-work.test.tsx` | the sentence "not saved" | the outbox and `unsavedWork()`. Equal |
| `screens.test.tsx` | the press on Next after a PIN | the fourth digit does it, and one more case counts a PIN once. Equal |
| `sign-out-app.test.tsx` | one press | the question between. Equal |
| `tab-bar.test.tsx`, `today-screen.test.tsx`, `next-work.test.ts` | nothing of `main`'s | they are the slice's own files, so I did not compare them with an earlier form |
| `class-names.test.ts` | nothing | the 44 px of whatever is pressed. It takes `p-4` as tall by its name; my measuring found nothing under 44 px |
| `fake-capture.tsx` | the step between a photo and the page | it presses "Use this photo" by itself, so its users never see the step. `camera.test.tsx` and the route tests go through the real camera page |

**The two stand-ins in `setup.ts` hide no fault, so nothing in them speaks against `checks-ok`.** `expo-sqlite/kv-store` is a map that never fails by itself; `theme.test.tsx` makes it throw at reading and at writing, and the app goes on in both. `expo-system-ui` always answers yes; the app ignores a no. What neither can show is that the two native parts are in the build: only a phone or the native build can.

**The words** are plain and true but for findings 2 and 9. To weigh with the client's people, not faults: "1 nos", "sign-off" and "Challan". A checklist that was sent back shows the clock of waiting, though it is the person's own to do; the drawing has it so.

**Scores.** Points 6 and 7 have none, for the reason the report gives.

| Screen | 1 | 2 | 3 | 4 | 5 | 8 | 9 | 10 | What keeps it from ten |
|---|---|---|---|---|---|---|---|---|---|
| Sign in | 10 | 10 | 10 | 10 | 10 | 9 | 10 | 9 | at twice the text Sign in is under the first screen |
| Choose and confirm a PIN | 10 | 10 | 10 | 10 | 10 | 9 | not drawn | 9 | at twice the text on a small phone the box is under a page of words |
| Type the PIN | 10 | 10 | 10 | 8 | 10 | 9 | 9 | 8 | no way to the email but five wrong tries |
| Authenticator code | 10 | 10 | 8 | 10 | 8 | 10 | not drawn | 8 | finding 9; Continue is silent until six digits |
| Update the app | 10 | 10 | 10 | 10 | 10 | 8 | not drawn | 9 | no journey; at twice the text on a small phone the button is cut by the fold |
| Today | 9 | 10 | 10 | 10 | 8 | 10 | 9 | 8 | finding 2: a visit left open yesterday is not there |
| Settings | 10 | 10 | 9 | 10 | 10 | 9 | 9 | 9 | the look before the work |
| The job | 9 | 9 | 5 | 10 | 7 | 8 | 8 | 7 | findings 1, 2 and 10 |
| Camera | 9 | 8 | 9 | 10 | 10 | 8 | 9 | 8 | finding 4; no real camera |
| Survey | 8 | 10 | 10 | 10 | 9 | 10 | 8 | 9 | findings 6 and 11 |
| Checklist | 10 | 8 | 10 | 10 | 9 | 10 | 8 | 8 | finding 3 |
| Material | 10 | 10 | 9 | 10 | 10 | 9 | 8 | 9 | with two deliveries the main button does not say in sight which one it is for |
| Signature | 9 | 10 | 9 | 9 | 9 | 9 | 8 | 9 | finding 7 |

With findings 1 to 4 fixed, no screen is under 8 but for what the report already names.

**Sound:** the four looks, with the contrast of every pair tested; no word past the edge but findings 3 and 11; no target under 44 px; every box and button with a name; one way back; no coordinate, whole phone number or id on a page. The slice changes only `apps/field` and documents. Its typecheck, its lint and the copy lint pass, and `phase4.md` says what the code does. `check-doc-links.py` names one orphan, the run file of `vs-kit`, which is not this slice's.

**Not checked:** a real phone, and so sunlight, a glove, TalkBack itself, the keyboard over the foot, the camera, the fingerprint, Android's own Back and the launch window; axe, `js-budget` and Lighthouse, which do not reach this app; the native build and Metro's bundle; the security suite, `pnpm build` and the web's journeys, since the slice has no server or web code. Check in, Claims and To check were not scored: they are part two's.

### 24-12-2026, seat 12, lane 790: the check of the fixes

**Verdict: yes, the slice may be prepared for the merge; nothing has to be mended first.** Findings 1 to 14 are closed, and so is the added fault. I found no way left to write a record to the wrong job. Two low findings are new, both for a follow-up. The owner's `checks-ok` is still needed, as the report says.

**Finding 1, each way in.** From the code, the field app has these (`grep` for `Modal`, `Question`, `More` and `capture.Camera`): eleven questions and sheets that belong to a page, one question over the code page, five cameras. Alerts open the job's page or Today only.

How it was run: the real app, router, lock, sync and store, with an office in memory, as the slice's route tests have it; two jobs in the same state, so a question of one also fits the other. For each pair the thing was opened on job A, the way was taken, everything that would answer it was pressed wherever it stood in the tree, and the outbox and the drafts were read with the job each names. That is 14 things by 14 ways, 196 pairs. **None wrote anything to B.** With the two files of the fix put back to the old code, the same probe did write "step done" to B, so it can see the fault.

| Way in | The nine questions and the sheet of a job (step done, visit done, More, checklist sent, survey submitted, photo off ×3, signature cleared or again) | The cameras of the survey, the checklist and a delivery | Sign out, in Settings |
|---|---|---|---|
| An alert of B | closed; nothing done | out of sight on A's own page, still A's; not on B | closed |
| A second alert (B, A, B), and two at once | closed on A too; the last alert wins | the same | closed |
| An alert, then the same work on B | closed | gone; B's page has none | closed |
| The phone's Back | closes it first; A's page stays | the slice's own test, with the real camera: the camera first, and it waits while a photo is kept | closed |
| A link to B's page, or B's work straight from A's | closed | gone | closed |
| The bar, then Today, then B | closed | out of sight, still A's | closed once Settings is left |
| Lock and unlock | gone; opens on Today | gone | gone |
| An alert while locked | gone; opens on B | gone | gone |
| Screen off and on | stays, on A; its answer is A's | stays, on A; its photo is A's | stays |
| Signed out from another place | gone, with the drafts kept | gone | gone |
| The code asked, an alert under it | put away, then closed | stays under the code page, still A's | put away, then closed |
| The office takes the job away | gone from sight (see N2) | gone from sight (see N2) | stays; it is of no job |
| The office puts the job on hold | those of the checklist and the survey go, and so does "Clear it"; step done, visit done, More, a delivery's photo and "Take it again" stay, all A's | stays; its photo is A's | stays |

The header's Back cannot be pressed under a question or a camera. Beside the pairs:
- **An answer on its way as the alert comes** (the store held back after "Mark it done", "Send it" and "Submit it"): B's page opens with nothing on it, and the record lands on A, for a step, a visit, a checklist and a survey.
- **A photo on its way** (shutter pressed, the alert, the same page of B opened, then the picture and later the place arrive): the photo and its place go to A, for all three cameras; B's page shows no photo.
- **A survey's answers** typed on A go to A each time the page is left.
- **Check in and Claims:** their cameras are kept to their place and their spend by the slice's own test, which I read; I did not run them against every way. The question over the code page signs the phone out and is of no job.

**Findings 2, 3 and 4, seen.** A stand-in of my own, made as the builder's (the app's screens bundled with esbuild, drawn in Chromium in Inter), with the code before and after side by side: light, dark, both with higher contrast, and twice the text light and dark at 360 by 780, then twice the text at 320 by 568.

| # | Before | After |
|---|---|---|
| 2 | "Nothing for you to do now", main button Directions, right above the visit of yesterday; Today does not name it | "Now: mark the visit of 22-12-2026 done", main button "Mark the visit done"; Today has it first under "Waits for you", or under the day's line when there is a visit today. Right in all seven |
| 3 | the answer 60 is not on the screen | 60 stands at the right, its long name on two lines; right in all looks |
| 4 | at 320 by 568 and twice the text the picture is 23 px high | 129 px, with the note, Cancel and the shutter whole; at 360 it is 413 px, 279 before |

**The others:** all closed, by the code, its test and, where it can be seen, a picture.
- **5:** the question's box ends at 548 of 568 px, clear of the phone's buttons; it ended at 568.
- **6:** the earlier job's survey is handed over; seen in my runs too, by a link from one survey to the other.
- **7:** `again` goes back when the page is left; its test walks it.
- **8:** the ground is no button and still closes at a press. What TalkBack says is not shown.
- **9:** the sentence names the form and the 30 days.
- **10:** the three buttons are one height at 320 px, on three jobs.
- **11:** "Check in", "To check" and "Outlet" are whole at 320 px.
- **12:** the hour and the photo's name are read once in the tree, and the double stop is gone.
- **13:** closed with 1; no question of A is left in the tree.
- **14:** More has no signature at the installation; it is there at the handover, or with a visit booked for it.
- **The added fault:** after signing with no signal the job goes on to "Mark it done"; my runs of "step done" all pass that way.

**The tests:** none removed, skipped or weaker. In `job-screens.test.tsx` the signature is opened from its row instead of More, because the visit that is now booked puts it there; both end in the same check. The spoken lines of `today-screen.test.tsx` are still compared whole. The two stand-ins in `setup.ts` are as the first review saw them, the file is untouched by this round, and what that review says of them holds: a small map, and a call that always answers yes. Nothing in them speaks against `checks-ok`.

**New findings**

| # | Severity | Where | What a person meets | Smallest fix |
|---|---|---|---|---|
| N1 | low, confirmed by a run | `apps/field/src/capture/device.tsx:155`, `FullCamera` | The authenticator code is asked while a camera is open. The phone's Back should leave the app; instead the first press closes the camera under the code page, out of sight, and only the second leaves. The camera listens again at each drawing, since `onCancel` is new each time, and so comes before the code page. Nothing is written or lost. It was there before this round | do not listen while `CoveredContext` is true |
| N2 | low, confirmed by a run | `job-screen.tsx`, `checklist-screen.tsx` and the like: the question is not drawn when the job is missing, so nothing closes it | The office takes a job away while its question or camera is open, and gives it back while that page still shows: the question or the camera opens again by itself. It is of the same job, and the person still has to press | set `asked`, `asking` and `camera` back when the job is not there |

**Scores.** Points 6 and 7 have none, as before: no session can check them here. Seven screens moved, and I agree with the builder's count but for the camera's 4.

| Screen | 1 | 2 | 3 | 4 | 5 | 8 | 9 | 10 | What keeps it from ten |
|---|---|---|---|---|---|---|---|---|---|
| Sign in | 10 | 10 | 10 | 10 | 10 | 9 | 10 | 9 | at twice the text Sign in is under the first screen |
| Choose and confirm a PIN | 10 | 10 | 10 | 10 | 10 | 9 | not drawn | 9 | at twice the text on a small phone the box is under a page of words |
| Type the PIN | 10 | 10 | 10 | 8 | 10 | 9 | 9 | 8 | no way to the email but five wrong tries |
| Authenticator code | 10 | 10 | 8 | 10 | 10 | 10 | not drawn | 8 | Continue is silent until six digits |
| Update the app | 10 | 10 | 10 | 10 | 10 | 8 | not drawn | 9 | no journey; the button is cut by the fold at twice the text on a small phone |
| Today | 9 | 10 | 10 | 10 | 10 | 10 | 9 | 9 | the day line's own measures; a long reason pushes the jobs far down |
| Settings | 10 | 10 | 9 | 10 | 10 | 9 | 9 | 9 | the look before the work |
| The job | 9 | 10 | 10 | 10 | 10 | 10 | 8 | 9 | the step line's own measures; no pump size and nothing left over, as reported; a tall open step |
| Camera | 9 | 9 | 10 | 9 | 10 | 8 | 9 | 9 | N1; no real camera |
| Survey | 8 | 10 | 10 | 10 | 10 | 10 | 8 | 9 | the well's own measures; a long page at twice the text |
| Checklist | 10 | 10 | 10 | 10 | 10 | 10 | 8 | 9 | the office's reason does not lead to its item |
| Material | 10 | 10 | 9 | 10 | 10 | 9 | 8 | 9 | with two deliveries the main button does not say in sight which one it is for |
| Signature | 9 | 10 | 9 | 10 | 10 | 9 | 8 | 9 | drawn with a made-up line; no "Cannot sign with a finger" |

**For the lead to accept or turn:** the checklist of `visual-build.md` asks for 9 or more at point 10, and two screens stand at 8. Type the PIN needs a way to the email in `src/auth`, which is not this slice's. The code page's silent Continue is held so by a test of `sr1-sessions-lockout`. Neither moved in this round, and both were in the report from the start.

**Checks:** `pnpm --filter @shakti/field test` 50 suites, 591 tests passed; its typecheck and `eslint apps/field --max-warnings 0` pass. The probe files are out of the tree again and the two files put back are as they were.

**Not checked:** a real phone, and so TalkBack, the camera itself, Android's own window of a question, the keyboard and sunlight; links from outside the app, which I opened through the router and not through Android; a question's colours in light, where my stand-in drew it dark; the code page's question as a picture; Sign in, the PIN pages, Update the app and Settings, whose scores are carried over from the first review, with the code page's 5 raised for the words of 9; axe, `js-budget` and Lighthouse; the native build, `pnpm build`, the security suite and the web's journeys, since no server or web code changed.

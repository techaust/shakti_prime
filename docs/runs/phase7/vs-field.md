# The field app's screens (vs-field)

| | |
|---|---|
| Branch | `feat/vs-field` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B for part one, A for part two ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers); lead to confirm) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted by seat 6, Opus 5.6 at high, 23-12-2026; the early check built by seat 13, Opus 5.6 at high, 23-12-2026 |
| State | early check built and pushed; stopped for the lead's look at the pictures |
| Next step | the lead looks at the pictures and answers the questions of the report; then points 4, 6 and 8 to 12 |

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

**The pictures** are in `docs/14-reviews/2026-12-vs-field`, 20 sheets, the largest 170 KB. They are for the lead's look only and are removed before the slice's prep. Each shows light, dark, both with higher contrast and text at twice its size, with the drawing beside it where the drawing has that page; every record in them is invented.
- Today: [today-looks](../../14-reviews/2026-12-vs-field/today-looks.png), [today-large-text](../../14-reviews/2026-12-vs-field/today-large-text.png), [today-no-signal](../../14-reviews/2026-12-vs-field/today-no-signal.png), [today-no-visits](../../14-reviews/2026-12-vs-field/today-no-visits.png), [today-reading](../../14-reviews/2026-12-vs-field/today-reading.png)
- The way in: [way-in-sign-in](../../14-reviews/2026-12-vs-field/way-in-sign-in.png), [way-in-pin](../../14-reviews/2026-12-vs-field/way-in-pin.png), [way-in-choose-pin](../../14-reviews/2026-12-vs-field/way-in-choose-pin.png), [way-in-code](../../14-reviews/2026-12-vs-field/way-in-code.png), [way-in-update](../../14-reviews/2026-12-vs-field/way-in-update.png), [way-in-no-signal](../../14-reviews/2026-12-vs-field/way-in-no-signal.png)
- The parts, with the bar under each: [parts-page-band-rows](../../14-reviews/2026-12-vs-field/parts-page-band-rows.png), [parts-boxes-choices](../../14-reviews/2026-12-vs-field/parts-boxes-choices.png), [parts-states-messages](../../14-reviews/2026-12-vs-field/parts-states-messages.png), [parts-more](../../14-reviews/2026-12-vs-field/parts-more.png), [parts-question](../../14-reviews/2026-12-vs-field/parts-question.png), [parts-serious-question](../../14-reviews/2026-12-vs-field/parts-serious-question.png), [parts-ends](../../14-reviews/2026-12-vs-field/parts-ends.png), [large-text-ends](../../14-reviews/2026-12-vs-field/large-text-ends.png), [look-chooser](../../14-reviews/2026-12-vs-field/look-chooser.png)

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

## Review

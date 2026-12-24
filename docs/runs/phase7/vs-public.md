# The landing page, sign-in and the privacy notice (vs-public)

| | |
|---|---|
| Branch | `feat/vs-public` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): how every person signs in **(lead to confirm)** |
| Usage | the outline by the lead on the PC, the brief drafted by seat 17, both Opus 5.6 at high, 23-12-2026 |
| Built by | seat 12 (lane 699; the fix round, lane 743; the pictures, lane 800), Opus 5.6 at high, 23-12-2026 |
| State | reviewed; the fix round done: S5, P10 and the lead's second point left, each with its reason; seat 20's check says it may go to the merge; `main` taken in by the lead (`3e5a33a7c`); the 45 pictures made, opened and verified; N1, N3 and the notice's paper journey mended (lane 808) |
| Next step | the lead: GitHub's run and the pull request; no picture needs to be made again |

## Brief
The owner approved the design on 23-12-2026. This slice builds the seven pages a person meets before signing in: the landing page, sign-in, the forgotten password, the new password, the code, the code's set-up and the privacy notice. What a password, a link, a code or the robot check must pass stays as it is.

**Read first:** [visual-build.md](visual-build.md) of this folder; [the design system](../../08-design-system.md) §2 to §7 and §11; [SECURITY](../../07-security.md) §2; the audit `public-knowledge` in `docs/14-reviews/2026-12-ux-audit/`, F26 to F29 and F46 to F52; the drawing's `pages/public.js` and `pages/public.css`, the entries `landing`, `signin`, `signin-forgot`, `signin-code`, `signin-setup`, `signin-password` and `privacy-notice`; and the report of the lane `public` in `design-proposal.md`. The drawing's papers, labels and emails are `vs-print`'s.

**Skills:** `vercel-react-best-practices`, `web-design-guidelines`.

**Needs and waits for:** `vs-kit` merged. `fu-page-weight` merged (it compiles the messages, lowers these pages' limits and brings `first-load.test.ts`). `fu-papers` merged (it changes `en.json` and the emails that lead here). `vs-shell` is not needed: no page here has the menu.

**Needed from `vs-kit`, each as a module of its own** beside `@shakti/ui/password-input`, because a public page may not load the kit's index: the day line, drawn by the server with no script; the tick box; the label-and-value list; and a notice band (went wrong, done, plain), which the brief of `vs-kit` does not list. The lead asks `vs-kit` for them while it is open **(lead to confirm)**. One that is missing at the start is reported, not built into `packages/ui` here.

### What the outline left to settle
- **No script on the landing page.** The page has no script of its own today, but the framework's comes with it: every page of Next's App Router loads it (152.0 kB on the branch of `fu-page-weight`, the same as the not-found page). The installed version (16.5.3) has a switch to leave it out, `unstable_runtimeJS`, only for the older Pages Router, where its name says it may go. **Settled (lead to confirm):** the landing page adds no script of its own, and everything on it works with scripts off; the framework's stays. Going further means a second router for one page, without the app's messages, metadata and weight check. It would save the visitor little: the page's one button leads to sign-in, which loads the same framework. The comment in `(public)/page.tsx` and the line of the design system that say "no script" are corrected.
- **The robot check.** Our documents plan Cloudflare Turnstile on the free plan with a widget in the mode Managed ([DEPLOY §1](../../runbooks/deploy.md#1-before-the-first-deploy-once-per-environment) step 7). **Unconfirmed:** that such a widget can stay out of sight until it needs the person, and the name of that setting (`appearance: 'interaction-only'`, from memory). The installed packages hold no types or text of the vendor's, no document of ours says it, and no widget exists. Point 6 is built so that the page is right either way.
- **The code's set-up in steps.** Three steps, as drawn, with one change: the code is typed in the last step, after the backup codes are kept, not in the second. Point 9 gives the reason **(lead to confirm)**.

### The points
1. **One frame for the seven pages** (F26, F47, F52), in `(public)/layout.tsx`: a "Skip to the page" link; a top with the logo, which leads to `/`; the page in one main region; a foot with Privacy notice and "The business system of the Shakti group, Jaipur." A person who comes from an email sees whose page it is.
   - Every link on these pages has one look, and 44 px of height on a phone.
   - The sign-in form's own Privacy notice link goes, since the foot has it.
   - The developer's credit stays on the landing page alone, with its link, by the owner's decision of 24-11-2026; the drawing repeats it on every page without the link **(lead to confirm)**.
   - The forms' words (`ClientMessages`, scope `public`) are sent to the four form pages only; the landing page and the notice carry them today for nothing.
   - The form pages share one column: heading, one sentence, body. A form that changes what it asks owns its heading, and the new heading takes the focus.
   - Kit: the type roles, the ground and spacing tokens. The public boxes and buttons stay those of `components/form.tsx`, which exist so that sign-in loads no class-merging code (WEB-1); they take the kit's tokens and sizes **(lead to confirm)**.
2. **Landing `/`** (F50, F51). Sign-in is offered once, beside the headline. Below stand one working day in a picture, four short parts (Sell, Deliver, Get paid, Get help) and the four companies.
   - **The day** is the kit's day line, sideways on a page and downward on a phone, with the drawing's four lanes. It holds kinds of work only, no name, record or figure, and its hour never moves. It is a picture with a text for screen readers, and its words come from the catalogue.
   - **The companies** stand at the end of the page, not in the foot, so that the foot is the same everywhere **(lead to confirm)**. Each company the client has named an officer for shows the officer's name, an email link and a phone link. A company without one shows its name only, and with none named the heading is "The four companies" (DP1's rule: nothing in place of what is missing).
   - The leads board, the nine cards, their pictures, the closing band, their words and `landing/line-icon.tsx` go.
   - The page's address, its description, the shared picture and the year of the credit stay.
   - The approval of 23-12-2026 takes the place of the decision of 24-11-2026 that this page is never edited. The drawn four parts do not name the field app, which that decision's "whole plan" included; the drawn words are built as they are **(lead to confirm)**.
3. **The landing page without script.** Every link is a plain address, nothing on it needs the browser to run code, and light or dark follows the device then. `first-load.test.ts` gets a case that the landing page and the notice reach no client file beyond the root layout's. A journey opens both with scripts off, reads them and reaches sign-in.
4. **Privacy notice `/privacy`** (F51, F52). The parts are listed first: beside the text and staying in view on a page, folded under "Parts of this notice" on a phone (the browser's own `details`, no script). What we collect is a list; how long we keep it is the kit's label-and-value list; the officers can be written to and called.
   - **No sentence changes its meaning.** The wording waits for the client's legal adviser (LAW-3). The text is cut into lines and rows and keeps today's words in full, also where the drawing shortens them ("The written transcript and summary of a call stay after its recording is removed"). One heading grows to "How to use your rights". The report shows old and new side by side.
   - **The date.** The drawing's two dates are invented, and the product has none. The page shows "In force since" only when `WORKSHOP_DEFAULTS.privacy.noticeInForceOn` holds a day; it is `null` until the client approves the text, and no line is shown until then **(lead to confirm)**. "It replaces the notice of" waits for a second version.
5. **Sign in `/sign-in`** (F46). Email, password, one full-width button, then Forgot your password? and how to get an invitation.
   - A refusal stands above the boxes with an icon: "That email and password don't match", then "Check the email, then type the password again." The email stays, the password is empty and has the cursor. The words are the same whether or not the account exists.
   - Too many attempts, a failed robot check and an outage use the same band with their own sentences. "You were signed out" is not a mistake and has the plain look.
   - The box is called "Work email".
6. **The robot check appears only when it needs the person** (new; `turnstile-widget.tsx`).
   - Its look is one named setting in the code: "when needed" asks the widget for it and keeps no room; "always" is today's, with its 65 px kept. "When needed" is built **(lead to confirm)**. If the vendor does not honour it, the check is seen, as today, and nothing else breaks.
   - A check nobody sees must not refuse a person who is quick. Today the form sent before the answer is there is refused with "We couldn't confirm you're a person". Pressing the button now waits for the answer, up to 10 seconds, with the button busy; then the form goes as it is and the server decides. After 3 seconds a line says that the check may need an answer. Both times are mine **(lead to confirm)**.
   - **The server's side does not change:** `verifyTurnstile()` still refuses a missing, failed or unreachable check.
   - Before go-live, whoever opens the vendor's account confirms the setting on the real widget; add that sentence to DEPLOY step 7.
7. **Forgotten password `/forgot-password`** (F49). After Send link, the heading becomes "Check your email", with the address typed, the two steps, Back to sign in, Send it again and Use a different email.
   - The answer is the same for any address, also the second time. The address is never put in the page's address.
   - Send it again is new here. It is a new sending with a fresh robot check, under today's limit of three in 15 minutes from one address; past it, the band says so.
   - The subject of the email named in the first step is `mail.resetPassword.subject`, read from the catalogue, so that the two cannot part.
8. **The code `/two-factor`** (F48). One large box with the number keys on a phone; it still takes a space between the digits.
   - The backup code has its own address, `/two-factor?use=backup`, with its own heading, title and sentence; the way back to the app's code and Back to sign in stand on both. The return path is kept, and `safeReturnPath()` still checks it.
   - A wrong code reads: "That code didn't work. Wait for the app to show the next one, then type it." That is true: a code is used up by its first try.
   - "Lost your phone and your codes? Ask an Executive to reset the app for you." exists today, as Reset authenticator app under Team members.
9. **The set-up, in three steps** (F28, F29), each with its heading and "Step 1 of 3":
   1. **Add a second check to your sign-in:** why, install an app, your password. Sign out is the way out, which is missing today.
   2. **Connect your authenticator app:** on a page the square to scan. On a phone "Open authenticator app" comes first (new; the drawn words are one letter too long for a button), a link the phone gives to its app, and the square is folded under "Scan from another phone". On both, "Type the key by hand" unfolds the key in groups of four with Copy key: the drawing only copies it, and a phone without the app or the clipboard would have no way on. Not every phone has an app that answers the link, so the page never says that it opened. Sign out stands here too, not Back: a second start makes a new key and the first entry in the app stops working, and one line says so.
   3. **Keep your backup codes:** the ten codes, with Download, Print (new) and Copy; the tick "I have kept these codes in a safe place"; the code the app shows now; Finish. Back returns to the same square.
   - **Why the code comes last.** The right code switches the second check on, and the answer to it renders the page again, which sends the person to Home. With the drawn order the codes would be lost at that moment, or on any closed tab, with the check already on; no screen makes new codes, so only an Executive's reset would help. With the code last, nothing is switched on until the codes are kept, as today. The drawn order costs a short-lived cookie, a change to the page's redirect and a screen to make new codes.
   - The link for the app, the key and the codes stay in the action's answer and the page's memory: never in an address, a log, an error report or the browser's storage. Print shows the codes and nothing else of the page.
   - Not built: the drawing's "You can make a new set at any time from your profile", since no such screen exists. It would be a new function of Settings, for the lead to place.
   - Finish returns to the page the person first asked for, as sign-in does; the set-up drops it today.
10. **New password `/set-password`** (F27). Each end has its heading and one real button: "Your password is saved" with Sign in; "This link no longer works" with Get a new link and Back to sign in.
    - A link that dies while the form is open gives the second page, not a red line under the boxes.
    - Two that differ are said under the second box, which has the cursor. A short or leaked password is said under the first. The line that counts characters stays `PasswordInput`'s.
11. **The documents:** [the design system](../../08-design-system.md) §6, the landing page's row, and a row for the public pages' frame; [SECURITY](../../07-security.md) §2, one line that the form waits for the check and that the second check goes on only after the codes are kept; DEPLOY step 7 as in point 6.

### Queries, and what the drawing shows that the product lacks
**No query is missing.** The landing page and the notice read `publishedGrievanceContacts()`, one read kept for five minutes; sign-in and the code read the session as today. No migration, no command, no event.

| Drawn | The product | Instead |
|---|---|---|
| The robot check only when needed | Unconfirmed on our plan | Built to be right either way (point 6) |
| Dates of the notice | No record | Hidden until the client's day is set (point 4) |
| A new set of codes from the profile | No screen | The sentence is left out (point 9) |
| The code before the backup codes | Would lose the codes | The code last (point 9) |
| Four officers, all named | Only those the client named | The company's name alone (point 2) |
| The credit on every page | The owner's decision: the landing page only | Kept so (point 1) |
| Names, addresses and codes to scan | Invented for the drawing | None is copied |

**New functions of the drawing:** the check out of sight (6), Send it again (7), the link that opens the app and Print (9), email and phone links of the officers (2, 4).

**Tests.** The unit tests run without a browser: the officers' list (named, not named, links); the notice with and without its day, and every period present; the headings of each state; the wait for the robot check as a pure function (answer there, late, never); the landing page's imports. `auth-actions.test.ts`: the set-up's answer carries the app's link, and its key is the same as the one shown. The tests of `verifyTurnstile()`, the lock, the limits and the links pass unchanged.

**Journeys** (`public.spec.ts`, and the notice's part of `privacy.spec.ts`), each with axe, in desktop light, desktop dark and phone:
- the landing page and the notice with scripts off, to sign-in;
- a wrong password: the band, the email kept, the cursor in the password box, then the right one signs in;
- a robot check that answers late, and one that never answers, with the stand-in (`e2e/support/turnstile.ts`) able to do both; the stand-in cannot prove the vendor's setting, and the report says so;
- the forgotten password: sent, sent again, a different email;
- a new password: two that differ, saved, Sign in; and a link that is used up, at the form's sending;
- the set-up: no Finish without the tick; the codes still there after a wrong code; reaching Home; on the phone project the app's link is there and is not pressed;
- the code: the app's, the backup page and back;
- by keyboard: the focus lands on each new heading.

**Pictures,** three looks each. Remade: `landing`, `sign-in`, `sign-in-wrong-password`, `forgot-password`, `set-password`, `set-password-expired`, `two-factor-enrol`, `two-factor-scan`, `two-factor-verify`, `privacy-notice`. New: `forgot-password-sent`, `set-password-differ`, `set-password-saved`, `two-factor-codes`, `two-factor-backup`. The year, the square, the key and the codes are masked. By hand, with no picture: 320 px, text at twice its size, higher contrast, the notice and the codes on paper.

**Weight:** no limit rises, and `js-budget.json` is not changed. After `fu-page-weight` the limits are `/` 160, `/privacy` 160, `/sign-in` 170, `/forgot-password` 167, `/set-password` 168 and `/two-factor` 169 kB. The steps, the wait and the folds need no library. Lighthouse as CI runs it, on `/` and `/sign-in`.

**Early check:** points 1, 3, 6 and 9 working with their unit tests, before the looks of the rest: the frame, the first-load case, the wait for the check, and the three steps with the code last. Say which modules `vs-kit` gave.

**Files owned:** `apps/web/src/app/(public)`; `apps/web/src/components/landing`; a new `components/public`; `components/auth` except `home-forms.tsx`; `components/privacy/grievance-contact-list.tsx` and its test; `beginTwoFactor` and the state types in `actions/auth.ts`; the message groups `landing`, `privacyNotice`, `auth.signIn`, `auth.forgotPassword`, `auth.setPassword` and `auth.twoFactor`, and `errors.sign_in_failed`, `errors.code_incorrect` and `errors.bot_check_failed`; `e2e/public.spec.ts`, `e2e/support/sign-in.ts`, `e2e/support/turnstile.ts` and the test "the privacy notice" of `e2e/privacy.spec.ts`; their pictures. Added to, not owned: `noticeInForceOn` in `workshop-defaults.ts`; the new button keys in the copy lint's list; one case in `first-load.test.ts`; the document lines of point 11.

**Do not touch:** `packages/ui` and `packages/tokens` (`vs-kit`); `app/layout.tsx`, `providers.tsx`, `app/error.tsx`, `app/not-found.tsx` and the shell (`vs-shell`); `components/form.tsx` and `form-button.tsx` beyond what adds to them, since the error pages, `FailureMessage` and the profile use them; `home-forms.tsx` (Change your password); the emails, `mail-copy.ts` and the group `mail`; `create-auth.ts`, `auth/turnstile.ts`, `proxy.ts`, `csp.ts`, `session-gate.ts`; the other parts of `components/privacy` (`vs-settings`); the field app's sign-in (`vs-field`).

**Borders for the lead to settle:**
- **Emails: `vs-print`.** The drawing's emails quote names this slice keeps as they are: "Staff sign in" and "Forgot your password?". The wrong-password notice can open the profile through `/sign-in?returnTo=/settings/profile`, which works today; it stops at the page, not at the box.
- **`home-forms.tsx` on Settings › Profile** needs one owner, `vs-shell` (the person's menu) or `vs-settings`.
- **The root error and not-found pages** are met by signed-out people too and have no top or foot. They belong with `vs-shell`, which could take this slice's frame.
- **The type rule of `vs-kit`:** its list of folders still to come names this slice's folders. Taking them off may change `eslint.config.mjs`, a checks file, and then the owner's `checks-ok` is needed.

**Size:** one slice, no split **(lead to confirm)**: seven pages over existing actions, with no data work. If it must be cut, cut between points 4 and 5: the frame, the landing page and the notice first; the five sign-in pages after them.

**Review checklist:**
- No answer, wait, focus or word tells whether an email has an account, sent once or twice.
- The robot check still fails closed; a form without an answer is refused by the server.
- The second check is off until the codes are ticked and the code is right; a closed tab at each step leaves the person able to start again.
- The key, the app's link, the codes, the link's token and the email are in no address, log, error report or picture.
- The notice says what it said; no date, name or period is invented.
- `returnTo` reaches no other site on any of the pages, the backup code's included.
- Axe, the keyboard, 320 px, twice the text, higher contrast; the boxes work with a password manager and a phone's own code filling.
- No page heavier than its limit; the landing page loads no script of its own.
- Every difference from the drawing is named with its reason, and the 10/10 checklist is filled in for all seven pages.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-public <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-public blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 12 (lane 699), cloud

The base is `main` with `vs-kit`, fu-page-weight and fu-papers in it. Points 1, 3, 6 and 9 work:

- **The frame (1):** `(public)/layout.tsx`, server text only: a link past the top, the logo, one main region, the foot. A page with a form sends the browser that form's words alone (`FormWords`).
- **No script (3):** the landing page, the notice and the frame reach no client file of ours; `first-load.test.ts` holds it, and its walk now follows the kit's own entries (`@shakti/ui/<part>`) too.
- **The robot check (6):** `robot-check-wait.ts` (the wait, pure), `useRobotCheck()` and the setting `ROBOT_CHECK_LOOK` in `turnstile-widget.tsx`. The form waits inside its own sending, so the button is busy; after 10 seconds it goes without an answer and `verifyTurnstile()`, unchanged, refuses it.
- **The set-up (9):** `enrol-form.tsx`: password, app, codes, with the code asked for last, after the tick. `beginTwoFactor()` answers with one thing more, `appLink`, the same link that is inside the square.
- **From the kit:** `day-line`, `section`, `facts`, `notice-band`, `checkbox` (`CheckField`, `ChoiceError`), `password-input` and `icons`. `StepLine` is not used: the drawing has three small bars beside "Step 1 of 3", where `StepLine` draws the named stages of a record.
- **Unit tests:** the wait (4 cases), the band's two lines for every sentence a public page can show (2), an answer that never arrives (3), the heading of each state and the sign-in's refusals (15), the notice (4), the officers (3), the first load (1 more); in the suite on Postgres the way back after signing in and the key inside the app's link.

### The build, 23-12-2026, seat 12 (lane 699), cloud: done

**What was built.** The seven pages to the approved drawing, points 1 to 11. Files: `app/(public)` (the frame and the six routes), the new `components/public`, `components/auth` (`sign-in-form`, `forgot-password-form`, `set-password-form`, `code-form`, `enrol-form` in place of `two-factor-forms`, the band, the field, the wait, the widget), `components/privacy/grievance-contact-list.tsx`, `components/button-look.ts`, and small additions to `form.tsx` and `form-button.tsx` that leave every other user's look as it was. `landing/line-icon.tsx`, the leads board and the nine cards are gone. No query, command, migration or event was added, so there is no `EXPLAIN`.

**Security, point by point.** `verifyTurnstile()`, `create-auth.ts`, the limits, the lock and the links have no change in code or test. The changes to `actions/auth.ts` are three: `beginTwoFactor()` also answers with the app's link; its square is drawn larger; and a sign-in with a screen to come back to goes by way of `/two-factor`, which sends everyone who is done straight on, so that the set-up no longer drops that screen. `safeReturnPath()` still reads `returnTo` on every page, and the suite has a case for another site. The email typed on the forgotten-password page stays in the page's memory; the answer, the wait and the words are the same for every address, the first time and again.

**The pages, seen beside the drawing** (production build and dev server; computer, phone, tablet, 320 px, text at twice its size, light, dark, the system's high-contrast colours, keyboard; sign in with no signal; the landing page and the notice with scripts off; the notice and the codes on paper). Scores are mine, against the ten points of the checklist.

| Page | Differs from the drawing, and why | Score, and what keeps it from 10 |
|---|---|---|
| Landing | The headline is 48 px (30 on a phone), not 60 and 40: the type roles stop there. The companies stand in the page and the credit on this page alone (points 1 and 2). An unnamed officer leaves the company's name alone. | 9: three of the four companies have no officer to show until the client names them |
| Sign in | None in the layout. The robot check cannot be shown as the vendor draws it. | 9: `ROBOT_CHECK_LOOK` is unproven on the real widget |
| Forgotten password | The first step names both emails, since an invited person who asks gets the one named "Your Shakti Prime sign-in". Send it again is a link, where the drawing has a button without a box. | 9: the first step is longer than drawn |
| New password | The saved page has the band with what comes next; the count of characters is the kit's. | 9: a person sees the leaked-password answer only after sending |
| The code | Use a backup code is an address of its own. | 9: a lost phone and lost codes still need an Executive |
| The set-up | The code is asked for last, in step 3, not in step 2 (point 9). No "new set from your profile": no such screen. No lock on the button that opens the app. | 9: step 3 asks for three things at once, the price of never losing the codes |
| Privacy notice | No dates (point 4). The periods are the kit's stacked facts, not a table of two columns. The bullets keep the full words. | 9: the wording and the day it is in force wait for the client's adviser |

**What I saw on each page**
- **Landing:** the headline and Staff sign in are on the first screen of a computer and a phone; the day line lies sideways from a tablet up and runs downward on a phone and at twice the text size; with scripts off it reads the same in light and dark, with the logo.
- **Sign in:** a refusal stands above the boxes, the email stays, the password is empty with the cursor in it, and no box is red. "You were signed out" is grey, not red. No room is kept for the robot check.
- **Forgotten password:** the page changes to "Check your email" with the address typed, two steps and three ways on; sent again, one line says so above them.
- **New password:** two that differ stay in their boxes, the second has the cursor and its sentence; a dead link gives a page with Get a new link, whether it was dead at the start or died with the form open.
- **The code:** one large box, the refusal under it, and the backup page with the way back.
- **The set-up:** the square from a tablet up, Open authenticator app first on a phone; the codes in two columns, one at 320 px; on paper only the codes, dark on white from the dark theme too.
- **Privacy notice:** the parts stay beside the text and fold on a phone; two pages on A4 without the list of parts.

**The checklist, point by point** (y: met; the notes stand below)

| Point | Landing | Sign in | Forgotten | New password | Code | Set-up | Notice |
|---|---|---|---|---|---|---|---|
| 1 Tokens and shared parts | y | y | y | y | y | y (a) | y |
| 2 The layout of its kind | y | y | y | y | y | y | y |
| 3 One place for actions, one main one | y | y | y (b) | y | y | y | y |
| 4 The way in and back | y | y | y | y | y | y | y |
| 5 Plain words; waiting and failed states | y | y | y | y | y | y | y |
| 6 axe, WCAG 2.2 AA, targets, focus | y | y | y | y | y | y | y |
| 7 Inside its weight; Lighthouse | c | c | y | y | y | y | y |
| 8 Journeys in three looks, pictures opened | d | d | d | d | d | d | d |
| 9 Beside the drawing, differences named | y | y | y | y | y | y | y |
| 10 Critique | 9 | 9 | 9 | 9 | 9 | 9 | 9 |

- **a.** The three small bars of the steps are drawn in the page; the kit has no part of that look.
- **b.** After sending there is no main button, as drawn: the next step is in the email.
- **c.** The weight is inside its limit. Lighthouse, which CI runs on these two pages, has not run here.
- **d.** The journeys run in all three looks. I opened my own pictures of the pages, not the baselines: those are the prep lane's to make and open.
- **10** is my own critique by the audit's questions, not a second person's; the design skill is not in this session.

**The notice, old and new.** The words are the same but for one heading. "How to use them" is now "How to use your rights". "What we collect" was one sentence of eight parts joined by semicolons and is now eight lines with the same words. "How long we keep it" was six sentences of the form "X: Y." and is now six pairs, X above Y, with the two sentences on transcripts and messages kept whole. The officers were one line, "company: name, email, phone", and are now the name with an email and a phone link. New around the text: "Parts of this notice", and "In force since", shown only once `WORKSHOP_DEFAULTS.privacy.noticeInForceOn` holds a day.

**Two things found on the way, both mended.** The sign-in page's own weight passed its 6 kB (10.3 kB): the logo's outlines were in it twice, and it carried the words of all the forms. Each page now sends its own form's words and errors (`FormWords`), and the logo's two words come from `public/brand/shakti-prime-words.svg`, which a test holds to the logo's own outlines. It weighs 5.8 kB and the limit is as it was. And in the system's high-contrast colours the main button had no edge; it has one there now, everywhere the public button is used.

**Checks, as measured** (on the slot's own database, 54331, and through the heavy-command lock)

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 workspaces pass |
| `pnpm lint` (whole repository), `pnpm format:check`, `pnpm copy-lint` | clean; `apps/web/e2e` linted again after its last edit |
| Unit tests | web 2,266 passed, 1 skipped; domain 4,291 passed and 1 failed, the generated list of defaults, which lacked the new line; made again with `machines:docs`, that file then 38 of 38; copy lint 20 |
| `pnpm build`, `js-budget` | `/` and `/privacy` 153.7 kB of 160, `/sign-in` 161.3 of 170, `/forgot-password` 160.7 of 167, `/set-password` 159.5 of 168, `/two-factor` 161.8 of 169, on the final build; the sign-in page itself 5.8 kB of 6 |
| Journeys, pictures not compared: `public`, `privacy`, `session`, `sign-ins`, `profile`, `copilot`, `converting`, `screen-pop` | on the fresh database, the final build and one `e2e:seed`, one project after another: desktop light 58 passed, desktop dark 58, phone 58 (39 journeys each and the 19 sign-ins of the set-up), none retried |
| `pnpm test:security`, whole suite | run by the seat session on a database made fresh for it, at `f932951fe`: db 111 files, 3,594 passed; domain 181 files, 2,810 passed; web 71 files, 800 passed, 3 skipped; 4 of 4 tasks |
| Lighthouse | not run: it is not installed here, and nothing may be fetched; CI runs it on `/` and `/sign-in` |

- **My own first run of the suites** had four failures. One was a wrong expectation in this slice's own new case of `auth-actions.test.ts`, corrected. Three were rows of the journeys' seed, which had run on that database first: a Co-pilot setting for company 3 (`alert-counts.test.ts`) and "Salary sheet journeys holiday" on 06-10-2026 (two cases of `attendance-review.test.ts`). The run on the fresh database bears that out.
- **The slot's database was empty when I first used it** (no role, no table), though the lane says it was running and ready. I ran `pnpm db:migrate`, `pnpm db:seed` and `e2e:seed` on it, and changed no row by hand. The rounds of journeys before the last ran on that database; the last ran on the fresh one.

**Assumptions** (calls the brief left open)
- "Send it again" counts under the same three in 15 minutes from one internet address; past it the band says "Too many attempts in a short time".
- The set-up's three small bars are drawn in the page, not with `StepLine`.
- The mail icon comes from `lucide-react`, since the kit's table has none.
- In the journey of the forgotten password each project comes from an internet address of its own, as three people do; the limit itself is tested there, not loosened.
- A call that never gets an answer says "We couldn't reach Shakti Prime" and keeps the email, in place of the error page.

**For the lead**
- `(bos)/layout.tsx` (the shell's) sends a person whose set-up is due to `/two-factor` with no `returnTo`; adding it there would keep the screen for a session that is already open.
- The kit could take a mail icon.
- `docs/runs/phase7/vs-kit.md` was an orphan to `check-doc-links.py` on the `main` this branch took, until this report named it.
- The stand-in for the robot check cannot prove the vendor's `interaction-only` look; DEPLOY step 7 asks for it on the real widget.
- **Pictures for the prep lane,** in three looks each. Remake: `landing`, `sign-in`, `sign-in-wrong-password`, `forgot-password`, `set-password`, `set-password-expired`, `two-factor-enrol`, `two-factor-scan`, `two-factor-verify`, `privacy-notice`. New: `forgot-password-sent`, `set-password-differ`, `set-password-saved`, `two-factor-codes`, `two-factor-backup`. That is 10 to remake and 5 to add, under `apps/web/e2e/__screenshots__`.
- `tools/copy-lint/copy-lint.config.json` has five new button keys; no checks file of the `checks-ok` list was changed.

### 24-12-2026, the lead's answers

Every finding is mended in this round, S1 first; S5 stays a follow-up (another file, and the lead has noted it for production's security round), and P10 is for the client's adviser.
- **S1:** judge where a browser would take it and not what the text looks like: resolve it against an origin of our own, refuse whatever leaves it, and hand on the resolved path, its query and its fragment, never the text given. Test it with the lists people attack with: dots in every place, single and double encoding, a backslash, tab and line break inside, `//`, `/\`, a scheme, a user part, a very long path, Unicode that folds to a slash or a dot; and by a browser on the three pages. Look for every other place that takes an address from outside and goes there (notices, the field app's links, the emails' links, Ask's sources), and say what each does.
- **S2:** a link pressed while the form waits goes at once, and the form is not sent afterwards.
- **S3:** the first of a list, or `/home`.

### The fix round, 23-12-2026, seat 12 (lane 743), cloud

**Checks, on the final code** (`93f74e324` and later commits of tests and documents only; the slot's own database, 54331; the heavy-command lock)

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `format:check`, `copy-lint`, document links | 12 of 12 workspaces; the rest clean |
| Unit tests | web 284 files, 2,666 passed and 1 skipped; domain 165 files, 4,302 passed; copy lint 20 passed |
| `pnpm build`, `js-budget` | passes; `/` and `/privacy` 153.7 kB of 160, `/sign-in` 161.7 of 170, `/forgot-password` 161.1 of 167, `/set-password` 159.6 of 168, `/two-factor` 161.8 of 169; the sign-in page itself 5.8 kB of 6. No limit raised |
| `pnpm test:security`, before any `e2e:seed` | db 117 files, 3,799 passed; domain 189 files, 2,992 passed; web 74 files, 823 passed and 3 skipped; 4 of 4 tasks. After it only the place of Sign out on step 3, the journeys and this document changed |
| The eight journey files on the fresh database, pictures not compared: `public`, `privacy`, `session`, `sign-ins`, `profile`, `copilot`, `converting`, `screen-pop` | desktop light 63 passed, desktop dark 63, phone 63 (44 journeys and the 19 of the set-up in each), none retried |
| Lighthouse | not run: not installed here; CI runs it on `/` and `/sign-in` |

A first run of the new journeys failed twice on one of them, "a form pressed again and again": the stand-in was answered before the page had drawn it, and Playwright's own `click()` waits for a busy button. Both were the journey's; the form had gone once each time. The journey was mended, not loosened, and the database was seeded again (`e2e:seed`) before the final run, since that run uses up its links and codes.

`main` is in by a merge commit (two conflicts, both sides kept; no other clash found in `actions/auth.ts`, `en.json` or the tests). Every finding of the review below, and the lead's two points:

| # | Result | Where, and its test |
|---|---|---|
| S1 | Fixed | `session-gate.ts:136`, `returnUrl()`: the address is resolved against an origin of our own, as a browser resolves it, and only the resolved one is judged and handed on, never the text given. Refused: another site; `//` left after folding; a path that folds out of the BOS; a backslash, a space, a tab, a line break; a coded slash, backslash, dot, percent sign or control character; any sign past plain English letters, such as a full-width slash or dot; more than 2,000 characters. `safeReturnPath()` and `safeReturnAddress()` both stand on it. A sign-in, a code, a backup code, the set-up and the company switch now go back with the screen's query (as fields) and fragment, as the lead words it; an address the app writes itself (`signInPath()`) still carries the path alone, so nothing searched for goes into it. `session-gate.test.ts`: 41 spellings through both functions; 45 cases failed before the fix; `auth-actions.test.ts`: four through signing in, one through a backup code; `public.spec.ts`: on the sign-in page, in its form put back by hand, on the code page, in the set-up and for a person already signed in, each ending on Home |
| S2 | Fixed | `components/auth/use-checked-form.ts:46` (new), for the three forms with the check: the wait is over before the action starts. A link or the browser's way back stops it and nothing is sent; pressed often, a form goes once; one sent before the scripts arrive waits too and goes once. The server's check is as it was. `robot-check-wait.test.ts` (stopped, it looks no more); three journeys in `public.spec.ts` |
| S3 | Fixed | `session-gate.ts:136`, `(public)/sign-in/page.tsx`, `(public)/two-factor/page.tsx`: the two functions take anything and answer `/home` for what is no text; the pages' types say that a field may come twice, and `/set-password` reads such a token as none. `session-gate.test.ts`, and the journey of S1 |
| S4 | Fixed | `enrol-form.tsx:316`, `KeepStep`: Sign out stands on step 3 as on the other two. The set-up's journey |
| S5 | Left, by the lead's answer | A follow-up for production's security round. I had written it with its test before that answer came, and took it out again; it is in the branch's history as `acb2abcfa` (four lines: the refusal makes the same two reads and nothing looks at them) |
| P1 | Fixed | `forgot-password-form.tsx:156`. The journey measures the page at twice the text size after Send it again |
| P2 | Fixed | `set-password-form.tsx:88`: the first box, unless the second is the one named. The invited person's journey |
| P3 | Fixed | `en.json`, `landing.day.hour` is "{hour}", as drawn. Seen on a tablet in both themes; the baseline `landing` holds it |
| P4 | Fixed | `forgot-password-form.tsx`, `SendAgainForm`: 16 px, and the three ways on in one group. Seen at every size; the baseline `forgot-password-sent` holds it. The same was put right for Back and Sign out in the set-up |
| P5 | Fixed, both places | `(public)/layout.tsx:21`, and one class in `shell/app-shell.tsx:171`; `feat/vs-shell` leaves that line as `main` has it. The keyboard's journey measures it on the public page |
| P6 | Fixed | `privacy-notice.tsx:112`: one officer in a row below 1024 px. By the classes alone, as the seed names one officer; no test |
| P7 | Fixed | `components/light-on-paper.tsx:21` (new): in print the whole page takes the light theme, from the same tokens as `print-sheet.tsx`, which now reads them from there. It stands on the notice and the set-up. Its test, and a journey that compares the notice on paper from the dark theme with the light one; the notice and the codes printed from the dark theme with backgrounds on and off, four PDFs, all dark on white |
| P8 | Fixed | `(public)/page.tsx:143`, `LINK_IN_TEXT`: as high as its line, and underlined. Seen; the baseline `landing` holds it |
| P9 | Fixed | `forgot-password-form.tsx:156`: the region is on the page before it speaks. `public-forms.test.tsx` |
| P10 | Left, as asked: no word is changed | For the client's list, below |
| Lead 1 | Done | `(public)/page.tsx:79` and `grievance-contact-list.tsx`. `(public)/landing.test.tsx`: none, three and four officers named; seen with RCREF's officer, whom the seed names |
| Lead 2 | Left | The kit's day line writes each mark's state under it on a phone (`TallLine`) and has no line for a half; an empty state would leave the "Done" sign with no word and take the state from a screen reader. It needs a change in `packages/ui/src/day-line.tsx`, which is not this slice's |

**Every other place that takes an address and goes there** (looked for in `apps/web`, `apps/field` and `apps/tally-connector`)

| Place | What it does | Result |
|---|---|---|
| The way to sign-in: `proxy.ts`, `(bos)/layout.tsx`, `use-command.ts`, Ask, Talk to Shakti | `signInPath()`, on the path the browser is at | Holds, on the same rule |
| The company switch | `safeReturnAddress()` in `switchEntity()` | Holds, on the same rule |
| Notices, in the bell and in an alert | `noticeHref()` builds a path from the notice's kind and ids; no address is stored | Holds |
| A pressed alert (`public/push-sw.js`, `sitePath()`) | Looks at the text: a leading `/` and not `//`, then resolves it to a whole address. A backslash (`/\other.site`) would pass | The text comes only from our own server's `noticeHref()`, signed with our push key, so nobody outside can reach it. **A follow-up:** compare the origin after resolving, one line; the file is not this slice's |
| Ask's and Talk to Shakti's sources | `sourceHref()` builds a path from the record's kind and id; the model gives neither | Holds |
| The link in a set-password email | `callbackURL` is judged by Better Auth, which lets `/leads/..//other.site` pass, but answers with a whole address on our own origin | Holds: it opens our own "not found" page. Tried on the installed library's own function |
| A file, a document, a recording, a privacy copy | The address comes from our own server's answer to a command, made by the file store | Holds |
| The field app: directions, the update | A `geo:` link or a fixed Google Maps address with the place coded into it; a fixed store address. An alert carries ids, never an address | Holds |
| The Tally connector's update | Only the one address `tallyConnectorReleaseUrl()` makes from the version | Holds |
| An advert's address in a WhatsApp message | Kept as text with the lead; no page makes a link of it | Holds |

**For the client's list (P10).** When some companies have named their grievance officer and one has not, the notice says "Write to or call the grievance officer of the company you deal with, named below", and that company is not below. Either all four officers are named together, or the adviser gives the sentence for a company that has none yet.

**The four differences from the drawing that the first report did not name**

| Difference | Now |
|---|---|
| The buttons of "Check your email", "Your password is saved" and "This link no longer works" stood under each other at full width | Built as drawn: side by side at their own width from a tablet up. Send it again keeps the look of a link |
| On a tablet the way in stands under the headline, not beside it | Kept: beside it, the headline at its size would break into three lines and the sentence would stand in 300 px; under it, both read as on a computer |
| The day on a phone is a list down the hours, about 700 px longer than the drawn picture | Kept: the Brief asks for the kit's day line, which runs down on a phone and can be read there without moving the page sideways |
| A refusal has a triangle, the drawing a circle | Kept: it is the sign of the kit's notice band, the same on every page of the app |

**The checklist again, page by page** (y: met)

| Point | Landing | Sign in | Forgotten password | New password | The code | The set-up | Privacy notice |
|---|---|---|---|---|---|---|---|
| 1 Tokens and shared parts | y | y | y | y | y | y, three small bars drawn in the page | y |
| 2 The layout of its kind | y (P3, P8 closed) | y | y (P4 closed) | y | y | y | y (P6 closed) |
| 3 One place for actions, one main one | y | y | y, no main one after sending, as drawn | y | y | y | y |
| 4 The way in and back | y | y (S1 to S3 closed) | y (S2 closed) | y | y (S1, S3 closed) | y (S4 closed) | y |
| 5 Plain words; empty, waiting and failed states | y | y | y | y (P2 closed) | y | y | **no: P10, the adviser's** |
| 6 axe, WCAG 2.2 AA, targets, focus | y (P5 closed) | y | y (P1, P9 closed) | y | y | y (P7 closed) | y (P7 closed) |
| 7 Inside its weight; Lighthouse | 153.7 of 160 kB; Lighthouse is CI's | 161.7 of 170; Lighthouse is CI's | 161.1 of 167 | 159.6 of 168 | 161.8 of 169 | 161.8 of 169 | 153.7 of 160 |
| 8 Journeys in three looks, pictures opened | journeys y; the baselines wait for the prep lane | the same | the same | the same | the same | the same | the same |
| 9 Beside the drawing, differences named | y | y | y | y | y | y | y |
| 10 Design critique, mine | 9 | 9 | 9 | 9 | 9 | 9 | 9 |
| What keeps it from 10 | The state of each mark said nine times on a phone (the lead's point 2, the kit's); no officer named yet | The robot check's look on the real widget is not proven | The first step is longer than drawn, as it names both emails | A leaked password is told only after sending | A lost phone with lost codes needs an Executive | Three things on step 3, the price of never losing the codes | P10; the wording and its day wait for the adviser |

**Assumptions**
- The robot check's wait also ends when the app's own link is pressed or the browser goes back, not only when the page is gone: on a slow line the next page takes a moment to come, and the check could have answered in it.
- A form sent before the scripts arrive leaves its boxes empty while it waits; what was typed is kept and goes.
- The company switch now hands on the fragment too, which `main` dropped; its test says so.
- The baselines to remake and to add are the ones named above; no other picture changes.

**For the lead:** the push alert's `sitePath()` and S5 are the two follow-ups; the state on the phone's day line is one for the kit.

### 24-12-2026, the lead: GitHub's run on `3e5a33a7c`, and the check

Run [51454440292](https://github.com/techaust/shakti_prime/actions/runs/51454440292): everything passes but nine pictures in each project (`privacy-notice`; `landing`, `sign-in`, `sign-in-wrong-password`, `forgot-password`, `set-password-expired`, `set-password`, `two-factor-enrol`, `two-factor-verify`), which are the ones lane 800 makes, and one figure: `/leads` weighs 55.4 kB of 55 for a tele-caller. The limit stays. `fix/fu-error-words` takes the error sentences out of every staff page and goes to the merge before this branch.
From seat 20's check, for seat 12 while the branch is open: **N1**, the form itself is remembered, not a yes or no, with a journey of four presses; **N3**, one line. Then the landing page's picture is made after N3. N2 and N4 are `main`'s and go on the lead's list.

### The pictures, 23-12-2026, seat 12 (lane 800)

Made on the production build of `59ae09587` (the tip with `main` in it, `3e5a33a7c`), in the Linux image by `e2e:snap`, `public.spec.ts`, `privacy.spec.ts` and `session.spec.ts` alone, one project at a time, each run on a database made fresh for it (54331) and through the heavy-command lock. No page, spec, mask or threshold was changed.

| Project | `--update-snapshots=changed` | Then without it, on a fresh database |
|---|---|---|
| desktop light | 47 passed | 47 passed, no picture changed |
| desktop dark | 46 passed, 1 flaky: it failed once and passed on its retry (below) | 47 passed, no picture changed |
| phone | 47 passed | 47 passed, no picture changed |

The 47 are 28 journeys and the 19 of the set-up.

**The pictures,** the same in each project, under `apps/web/e2e/__screenshots__`:
- **Changed, 10 in each, 30 in all:** `landing`, `sign-in`, `sign-in-wrong-password`, `forgot-password`, `set-password`, `set-password-expired`, `two-factor-enrol`, `two-factor-scan`, `two-factor-verify`, `privacy-notice`.
- **New, 5 in each, 15 in all:** `forgot-password-sent`, `set-password-differ`, `set-password-saved`, `two-factor-codes`, `two-factor-backup`.
- **As they were:** `privacy-case-copy-ready`, `privacy-erase-dialog`.
- **Removed: none.** The files of the three specs are the names the specs ask for, 17 in each project (`session.spec.ts` takes no picture). No picture of another spec changed.

**What I saw,** all 45 opened, beside the drawing; the light, dark and phone pictures differ only in theme and width, and no phone picture is wider than its 400 px.

| Page | Seen |
|---|---|
| Landing | One button beside the headline, under it on a phone; the day with plain hours and the sun clear of them, down the hours on a phone; the four companies, RCREF with the seed's invented officer; the credit's year masked |
| Sign in | Both boxes empty, no ring, no room kept for the robot check. Refused: the band above the boxes, the seed's invented email kept, the ring on the empty password box, as the Brief asks |
| Forgotten password | One box and Send link. Sent: the invented address whole, two steps, Back to sign in and Send it again side by side (under each other on a phone), Use a different email below |
| New password | Two empty boxes. They differ: dots only, the sentence and the ring on the second box. Saved and the dead link: buttons at their own width, full width on a phone |
| The code | One large empty box, no ring; the backup page the same with its own heading; both ways back on one line |
| The set-up | Step 1, 2 and 3 with one, two and three bars. The square, the key and the ten codes are wholly masked; Open authenticator app stands first on a phone; Back and Sign out on step 3 |
| Privacy notice | The parts beside the text, folded on a phone; the periods as pairs; no date; the seed's invented officer |

**Mended:** nothing; no picture showed a fault of a page.

**For the lead: one journey can fail GitHub's run,** which counts a flaky journey as a failure. "on paper the privacy notice is light, whatever the theme" (`public.spec.ts:53`) failed once in the dark update run, at line 68. Run alone, 40 times in each desktop project with no retry, it failed once in each: in light the colours after the switch to dark were still the light ones, and in dark the first reading, after the switch to light, was still the dark one. The journey reads the colours at once after `emulateMedia()`, while the app's theme script (`next-themes`, `app/providers.tsx`) sets `data-theme` on the page a moment later. That is the journey's haste and not the page's: paper takes its colours from CSS alone, and line 69, which reads them, never failed. I left it, as the lane asks for a report here. What I would do, not tried: wait in `looks()`, before the colours are read, for `html` to have `data-theme` equal to `colorScheme`; no assertion gets looser.

**N1 and N3 of seat 20's check are still open.** The lead's note above came to the branch while the pictures were being made, and this lane is the pictures alone, so neither is in it. N3 (`xl:grid-cols-4`) changes the page only from 1024 to 1279 px: our `xl` starts at 1280, the width of the computer's pictures, and the phone's are 400, so by reading it needs no new picture of the landing page. N1 changes no look. The nine pictures that GitHub's run names are among the ten changed here; `two-factor-scan`, the tenth, stands behind `two-factor-enrol` in the same journey, which stopped there.

### The last points, 24-12-2026, seat 12 (lane 808), cloud

| Point | What was done | How it is proven |
|---|---|---|
| N1 | `components/auth/use-checked-form.ts`: the form sent before the scripts is remembered itself, no longer a yes or no. React hands over one form for every press; the last press is kept, waits for the check and goes, and the others are dropped. The action itself now only sends | Two journeys in `public.spec.ts`, four presses each, with a stand-in that lets an answer count once (`takeEachAnswerOnce`). Before the fix both failed: three forms went with the right password, and the wrong one was not told as one. Now one form goes each time, and the wrong password says "That email and password don't match" |
| N3 | `(public)/page.tsx:127`: `xl:grid-cols-4` for the companies | Seen at 1024, 1100, 1180 and 1280 px with "privacy@shaktisupreme.example" under all four (written into the page in the browser, no row changed): two in a row up to 1180, four at 1280, every email whole |
| The notice on paper | `looks()` waits until the page has taken the theme (`data-theme` equal to the one asked for) before it reads a colour; its assertions are as they were | 40 repeats in each desktop project, no retry: 40 of 40 in both |

**The landing page's pictures stay as they are.** At 1280 and at 400 px the page is the same picture, to the byte, with `lg:` and with `xl:`.

**Checks, of what these touch:** typecheck of `web`, lint and format of the three folders; the unit tests of the public and sign-in parts, their pages and their words, 209 passed; the production build, every page inside its limit (`/` 153.7 of 160, `/sign-in` 161.7 of 170, `/forgot-password` 161.2 of 167, `/two-factor` 161.9 of 169); `public.spec.ts` whole in the three projects, 39 passed in each (20 journeys and the 19 of the set-up), none retried, pictures not compared. The security suite was not run again: no server code changed.

## Review

### Review, 23-12-2026, seat 20 (lane 708), Opus 5.6 at high

Read at `dc4e4c657`, against its base `a5540043c` and today's `main` `809114a64`. **State of this section:** complete. One finding blocks the merge (S1).

**How it was run.** The production build of this branch (`next start`) on this VM, on the slot's own database, migrated and seeded with the review's own people. Two outside services were answered inside the VM by a stand-in, so nothing left it: Cloudflare's check of an answer (accepts what the page's stand-in gives, refuses any other, or fails to answer) and the list of leaked passwords (always clean). The real widget and Cloudflare's real answer are therefore not proven here.

#### Security: findings

| # | Severity | Where | What is wrong, and what happens | How confirmed | The fix |
|---|---|---|---|---|---|
| S1 | **High** | `apps/web/src/session-gate.ts:121` (`safeReturnPath`), used by `actions/auth.ts:91`, `(public)/sign-in/page.tsx:29`, `(public)/two-factor/page.tsx:40` | **The way back can lead to another site.** The check looks at the text of the path, not at where a browser takes it. `/leads/..//evil.example` starts with `/leads/`, so it passes; the browser then folds it to `//evil.example`, which is another site. A person who opens `/sign-in?returnTo=/leads/..//evil.example` from a message and signs in on our own page lands on `http://evil.example/`, which can look like ours and ask for the password again. The fault is `main`'s: the function is the same there to the letter, and so is `verifyBackupCode()`, through which it was reached too. The slice did not make it, but it owns these pages, its brief promises "reaches no other site on any of the pages", and it sends more people through `returnTo`. | Running: four spellings (`/leads/..//evil.example`, `/leads/../..//evil.example/x`, `/leads/%2e%2e//evil.example`, `/home/x/../..//evil.example/sign-in`) after a password, and one after a backup code; the browser asked for `http://evil.example/` each time. Someone already signed in gets our own "not found" page instead. | Judge the folded path: `const url = new URL(raw, 'http://bos.invalid')`; answer `/home` unless the origin is still that one, the path holds no `//`, and `isBosPath(url.pathname)`; return `url.pathname`. Add the four spellings to `session-gate.test.ts`. `safeReturnAddress()` on `main` rests on the same function: it compares the raw path with the answer, so read it again with the fix. If the lead prefers it as a fix of its own on `main`, this slice waits for it. |
| S2 | Medium | `components/auth/turnstile-widget.tsx:58-76` (`answered`), and the three forms that wait inside their action | **While a form waits for the robot check, no link on the page works.** The wait is inside the form's action, and the framework holds every change of page until an action ends. A person who presses Sign in and then Forgot your password? or the logo sees nothing happen for up to 10 seconds; the form is still sent after they asked to leave; and if the check answers meanwhile they are signed in and taken to Home. The comment and the interface say the opposite ("False when the person has left the page meanwhile: the form must then not be sent"), and that branch was never reached in the trials. It matters most where the vendor is blocked or slow, which is when a person looks for another way. | Running: four trials (the link and the logo, with and without a late answer). The page stayed for 9.6 s after the press and one form was sent each time. | Wait before the action starts: in `onSubmit`, `preventDefault()`, wait with a state of its own, then `requestSubmit()` or start the action; stop the wait when the form leaves the page. Add the case to `public.spec.ts`. At the least, correct the comment. |
| S3 | Low | `(public)/sign-in/page.tsx:29`, `(public)/two-factor/page.tsx:40` | An address with `returnTo` twice (`?returnTo=/leads&returnTo=/home`) gives a list, not a text, and the page fails with 500 and "Something went wrong on our side". On `main` too, by reading. | Running, both pages | Take the first when it is a list, or let `safeReturnPath()` accept `unknown` and answer `/home`. |
| S4 | Low | `components/auth/enrol-form.tsx` (`KeepStep`) | When the session has ended by step 3, Finish says "This sign-in took too long. Please sign in again.", but the step has no way to sign in: Sign out stands on steps 1 and 2 only. | Running: cookies removed at step 3 | Put `SignOut` on step 3 as well, or a link to sign in beside that sentence. |
| S5 | Low, `main`'s | `auth/create-auth.ts:779-798` | A suspended person's wrong password is answered about 4 ms sooner than an active one's (74.6 against 78.7 ms, 160 of each), since the refusal comes before two reads of the account. Too small to see over the internet from a few tries, but it is a difference and not noise. The slice does not touch the file. | Running, see below | A follow-up: let the refusal take the same reads. |

#### Security: the lead's line, point by point

| Point | Result | How |
|---|---|---|
| What a password, a link, a code and the robot check must pass | **Unchanged.** Every file of `apps/web/src/auth` is the same as today's `main` but `public-errors.ts`, which only lists sentences for the browser. In `actions/auth.ts` the only changes are the three the report names. `packages/contracts`, the domain's lock and the limits have no change by this slice | Reading: `git diff` against the base and against `main` |
| The robot check fails closed | A form with no answer is refused after 10.5 s, and Cloudflare is not even asked; a forged answer is refused; an unreachable vendor gives its own sentence and refuses; an answer is used once, and the second try carries a new one | Running |
| A form sent before the check answers | It waits with the button busy, one form is sent however often the button or Enter is pressed, a line appears after 3.2 s, and a late answer signs in. But see S2 | Running |
| A form sent before the page's scripts are there | It is kept and sent once they arrive; the password is never in the address. With scripts off nothing is sent, as the check needs them | Running |
| Same words whether or not an account exists | The sign-in page after a refusal is the same to the character, with the same focus, for an active, unknown, suspended and invited person and one with a second check. The forgotten-password page is the same for the first four, sent and sent again | Running: the page's own markup compared |
| Same time whether or not an account exists | See the table below: no difference for sign-in between an account and none, nor for the forgotten password. S5 is the one exception | Running |
| The way back leads nowhere outside | **Fails: S1.** Eight other spellings (another site, `//`, a backslash, `javascript:`, a tab, a line break, coded slashes, a name that only starts like ours) all go to `/home` or stay on our site; a hidden field changed by hand does not leave either | Running |
| The app's link, the key and the codes are in no log, address or history | In no request's address, page address, title, browser storage, cookie, history state, performance list or console, and not in the server's log; the answer that carries them is `no-store`; Back after finishing shows none of them. Error reports: `sentry-options.ts` sends every report and breadcrumb through the scrubber and records no screen | Running; the error reports by reading |
| The set-up leaves nobody half way | A closed tab at step 3 and a fresh sign-in both begin again; the first key's code is then refused; nothing is sent without the tick; `returnTo` is kept to the end (`/settings/profile`) | Running |
| The link of a new password | The page is `no-referrer` and `no-store`; a used link shows "This link no longer works" | Running |

**The times.** Straight to the server's actions on the production build, each kind turn about in random order, four tries for each account from one address and each try of the forgotten password from an address of its own, so no lock or limit was reached or loosened. The other lane's suite ran beside it, which the turn about evens out. Middle value, with the middle half in brackets, in ms; p is from 4,000 random re-mixings.

| | An account | No account | Suspended | Invited |
|---|---|---|---|---|
| Sign in, wrong password | 78.7 (74.5 to 84.5), 160 | 78.3 (73.0 to 83.0), 160, p 0.67 | 74.6 (69.7 to 78.5), 160, p under 0.001 | 81.4 (76.5 to 85.7), 48, p 0.18 |
| Forgotten password | 5.6 (5.3 to 6.1), 160 | 5.7 (5.2 to 6.2), 160, p 0.25 | 5.6 (5.1 to 6.2), 160, p 0.82 | 5.8 (5.4 to 6.4), 48, p 0.08 |

**For the prep lane.** `main` has moved by 423 commits since this branch's base. Taking it conflicts in `apps/web/src/i18n/client-namespaces.test.ts` and `tools/copy-lint/copy-lint.config.json` (tried with `git merge-tree`, nothing written); `actions/auth.ts` merges by itself, with `main`'s `safeReturnAddress()`.

#### The pages: how they were looked at

The seven pages in 22 states (each form fresh, refused, waiting, with no signal, saved, dead) on the production build, at 1280, 820 and 390 px in light and dark, then at 320 px and at twice the text size on a phone and a computer, each beside the drawing where it has that state. The landing page and the notice a second time with three invented officers, one with a very long email, and one company without. Every picture was opened. The drawing is on `origin/docs/design-proposal`, as `visual-build.md` says; `origin/docs/design-approved` is merged and gone, and never held it, so the line "Read first" of the Brief names a branch that is no longer there.

#### The pages: findings

None of these blocks the merge. P1 to P5 are a line or two each and can go in with S1.

| # | Severity | Where | What is wrong, and what happens | How confirmed | The fix |
|---|---|---|---|---|---|
| P1 | Medium | `components/auth/forgot-password-form.tsx:176` | At twice the text size on a phone, "Check your email" runs past the screen after Send it again: the page is 448 px wide on a screen of 390, as the address in the new sentence does not break. The same address in the sentence under the heading does. | Running, measured and seen | `wrap-anywhere` on that sentence |
| P2 | Low | `components/auth/set-password-form.tsx:85` | With no signal, Save password empties both boxes and leaves the cursor in the second, "Type it again". The person types there first and is then sent back to the empty first box. | Running | Give `useFormFeedback` a box to go to: `#password`, unless the answer's field is `confirm` |
| P3 | Low | `(public)/page.tsx`, `components/public/day-picture.tsx`, `en.json` `landing.day.hour` | On a tablet the glow of the sun covers the first figure of "12:00". The drawing has plain "9" to "19", which leave it room. The first and last hours also stand closer to their neighbours than the rest. | Running, light and dark | `"hour": "{hour}"` |
| P4 | Low | `components/auth/forgot-password-form.tsx:166` | After Send it again there are 8 px between the sentence, or the red band, and Back to sign in, where the page has 16 elsewhere; and Send it again and Use a different email stand further apart than the other links. The robot check's `-my-2` takes the space. | Running, every size | `gap-4`, and Use a different email in the same group |
| P5 | Low | `(public)/layout.tsx:21` | "Skip to the page" is drawn with no space inside its box: the words touch the edge, and it lies over the logo. `focus:not-sr-only` sets the padding back to 0 after `px-3 py-2`. The app's own (`shell/app-shell.tsx:188`) has the same fault on `main`. | Running: padding 0, 117 by 22 px | `focus:px-3 focus:py-2`, in both |
| P6 | Low | `components/public/privacy-notice.tsx:111` | On a tablet the officers stand two in a row in a narrow column, and an ordinary email breaks before its last letter ("privacy@shaktisupreme.exampl", "e"). The drawing has one in a row there. | Running, 820 px | `lg:grid-cols-2` |
| P7 | Low | `components/auth/enrol-form.tsx:284`, `components/public/privacy-notice.tsx` | On paper from the dark theme. **The codes:** with the browser's "Background graphics" on, they print dark on black and cannot be read (it is off by default, and then they are dark on white, as the report says). **The notice:** with it off, the text prints in pale grey, 2.5 to 1 on white; `main`'s has the same tokens. | Running, four PDFs | In print, let the whole page take the light theme's text and ground, not the codes' block alone |
| P8 | Low | `(public)/page.tsx:127` | On a phone the credit's second line stands further off than a line of text should, as its link is 44 px high inside the sentence. | Running | Let the link be plain text height there; a link inside a sentence is excepted from the target size |
| P9 | Low, plausible | `components/auth/forgot-password-form.tsx:175-178` | "A newer link is on its way" comes to the page together with its `role="status"`. Some screen readers speak only what changes inside a region that was already there, so the answer to Send it again may go unheard, with the focus still on the button. | Reading, and the page's tree | Keep an empty status region on the page and put the sentence in it, as the robot check does |
| P10 | Low, `main`'s | `components/public/privacy-notice.tsx:105` | When some companies have an officer and one has not, the notice says "the grievance officer of the company you deal with, named below", and the last company is not there. The landing page shows its name alone. The words wait for the client's adviser. | Running | For the client's list: name all four officers together, or give the adviser the case |

**Differences from the drawing that the report does not name,** for the lead to accept or not; I would accept all four:
- On a tablet and a computer the drawing sets the buttons of "Check your email", "Your password is saved" and "This link no longer works" side by side at their own width; the app stacks them at full width, like the other forms.
- On a tablet the drawing's headline has the way in beside it; the app has it below, and beside only from 1024 px.
- The day on a phone is a list down the hours, as the Brief says, about 700 px longer than the drawn picture.
- A refusal has the kit's triangle, where the drawing has a circle.

#### The checklist, page by page

y: met. A number names the finding that costs the point.

| Point | Landing | Sign in | Forgotten password | New password | The code | The set-up | Privacy notice |
|---|---|---|---|---|---|---|---|
| 1 Tokens and shared parts | y | y | y | y | y | y, three small bars drawn in the page | y |
| 2 The layout of its kind | P3, P8 | y | P4 | y | y | y | P6 |
| 3 One place for actions, one main one | y | y | y, no main one after sending, as drawn | y | y | y | y |
| 4 The way in and back | y | **S1**, S2, S3 | S2 | y | **S1**, S3 | S4 | y |
| 5 Plain words; empty, waiting and failed states | y | y | y | P2 | y | y | P10 |
| 6 axe, WCAG 2.2 AA, targets, focus | y | y | P1, P9 | y | y | y | y; paper: P7 |
| 7 Inside its weight; Lighthouse | 153.7 of 160 kB; Lighthouse not run | 161.3 of 170; Lighthouse not run | 160.7 of 167 | 159.5 of 168 | 161.8 of 169 | 161.8 of 169 | 153.7 of 160 |
| 8 Journeys in three looks, pictures opened | the baselines wait for the prep lane | the same | the same | the same | the same | the same | the same |
| 9 Beside the drawing, differences named | two not named | the triangle | buttons not named | buttons not named | y | y | y |
| 10 Design critique | 8 | 9, once S1 and S2 are closed | 7 | 9 | 9, once S1 is closed | 9 | 9 |
| What keeps it from 10 | The sun over the hour; the long list on a phone; three companies with no officer yet | The robot check's real look is not proven | The crowded and overrunning state after Send it again; a long first step | The cursor in the wrong box with no signal | A lost phone with lost codes needs an Executive | Three things on step 3, the price of never losing the codes | The day and the wording wait for the adviser; officers on a tablet |

P5 costs every page the same small thing and is not repeated in the table.

#### The notice, old and new

The old text is the same on this branch's base and on today's `main`. **No sentence changes its meaning.** The headings, parts and officers' lines not listed here are the same to the letter.

| Part | Old | New |
|---|---|---|
| Title and first paragraph | "This notice explains how the companies of the Shakti group (…) use the personal details of …" | The same |
| What we collect | "Your name, phone numbers and email address;" | "Your name, phone numbers and email address" |
| | "your address, village and the details of your site;" | "Your address, village and the details of your site" |
| | "what you ask us about and what we quote, sell, deliver and install for you;" | "What you ask us about and what we quote, sell, deliver and install for you" |
| | "our calls and WhatsApp messages with you;" | "Our calls and WhatsApp messages with you" |
| | "your payments;" | "Your payments" |
| | "when you agreed to be contacted;" | "When you agreed to be contacted" |
| | "photos of your site and of the work, with where and when each was taken;" | "Photos of your site and of the work, with where and when each was taken" |
| | "and your signature when the work is handed over." | "Your signature when the work is handed over" |
| | "For our staff, we also keep each attendance check-in with the place it was made." | The same |
| | "We never keep Aadhaar numbers: if a document shows one, we hide all but its last four digits before we store it." | The same, its first five words in bold |
| Why we use it; Who sees it | Two and four sentences | The same |
| How long we keep it | "Bills, orders that were dispatched or invoiced, proformas and payments: 8 years." | The same words above "8 years" |
| | "Identity documents (with the Aadhaar number hidden), electricity bills and subsidy documents: for the life of the project and 8 years after it." | The same words above "For the life of the project and 8 years after it" |
| | "Recordings of calls: 12 months. The written transcript and summary of a call stay after its recording is removed." | "Recordings of calls" above "12 months", then the second sentence whole |
| | "Photos and documents you send on WhatsApp: 3 years. The text of the messages stays." | The same words above "3 years", then the second sentence whole |
| | "Enquiries that did not go ahead: your details are removed 24 months after we last heard from you." | The same words above "Your details are removed 24 months after we last heard from you" |
| | "The record of who changed what, and when: 8 years." | The same words above "8 years" |
| Your rights | Three sentences | The same |
| How to use your rights | Heading "How to use them" | Heading "How to use your rights" |
| | "Write to or call the grievance officer of the company you deal with, named below. …" and, with none named, "Tell any of our staff, who will pass it on to the right person. …" | The same |
| | One line: "company: name, email, phone" | The company, the name, an email link and a phone link |
| If you are not satisfied; If your details are put at risk | One sentence each | The same |
| New | | "Parts of this notice", the list of parts; "In force since (day)", shown only once the client has set the day, and not shown now |

#### What was checked and found sound

- **axe,** with the rules of WCAG 2.2 AA and good practice: nothing in any state, size or theme; a box without a label put on the page on purpose was caught, so the check does run. Every target is 44 px high on a phone and 24 elsewhere; the tick's row is 44.
- **By keyboard:** the way past the top works, the order is the order read, every stop has a visible ring and none is covered. Each new heading takes the focus; a refusal puts it in the box to correct; the folds, the tick and every button answer to the keys. The tick left out is said in our own words and nothing is sent.
- **A screen reader's tree:** one heading of the first level for each state, the parts named, the day read as one picture with its sentence, refusals as alerts and wrong values tied to their boxes.
- **Scripts off:** the landing page and the notice read the same in light and dark, the fold opens, its links lead to their parts and Staff sign in leads on.
- **No signal:** the seven forms tried (all but the backup code's) say "We couldn't reach Shakti Prime" and work again when it returns; the email, the tick and the codes stay.
- **The system's own colours** (high contrast, light and dark): every button and box has an edge, and the square keeps its white ground.
- **Checks run again here:** `pnpm build`; `js-budget`, 137 pages inside their budgets; copy lint; and the unit tests of the slice's folders, the messages, the style rules, the first load and `session-gate`, 120 passed in 14 files.
- **The tests:** the new ones assert what they name, and no test is skipped or weakened. One promises more than it proves: "never to another site" in `tests/auth-actions.test.ts` tries two plain spellings, and S1 passes it.
- **The documents:** SECURITY §2, the design system §6, DEPLOY step 7 and the generated list of defaults match the code, but for one sentence that S2 makes untrue in the widget's own comment.

#### What was not checked

- The journeys were not run here. `public` and the changes to `privacy` and `session` were read; `sign-ins`, `profile`, `copilot`, `converting` and `screen-pop`, which the slice does not change, were not opened. The builder's report says all pass.
- `pnpm test:security`, the whole-repository lint and typecheck were not run again, and no picture was made or changed for the baselines.
- The real robot check, the real list of leaked passwords, Lighthouse, a real phone, a real authenticator app opening from the link, and a real screen reader.
- The slot's database (54332) now holds the review's own people and three invented officers. The journeys need a fresh one.

**The verdict: S1 blocks the merge.** With S1 fixed and tested the slice can go on; S2 is worth its fix in the same round, since it touches how every person signs in, and P1 to P5 cost little beside it. The rest are follow-ups.

### The check of the fixes, 23-12-2026, seat 20 (lane 744), Opus 5.6 at high

**The verdict: yes, it may be prepared for the merge.** S1 to S4 and P1 to P9 are closed for the cases the review named; S5 is left on purpose. No finding is High or Medium. Four are Low, N1 to N4, and none has to be mended first; N1 is worth its few lines while the branch is open.

**What was read and run.** Run at `8099730fa` (the code of `d18ddcd32`), on its production build, with the slot's own database, stand-ins for the robot check and the leaked-password list, and nothing sent outside the machine. The lead's merge `3e5a33a7c` was only read, not run (below).

#### Findings

| # | Severity | Where | What goes wrong, and for whom | How confirmed | The smallest fix |
|---|---|---|---|---|---|
| N1 | Low | `components/auth/use-checked-form.ts:58-68` | **The sign-in form pressed more than once before the page's scripts arrive goes more than once** when the check answers at once. Two presses send two forms, and the first carries no answer. The right password still signs in. A wrong one, pressed three times or more, ends on "We couldn't confirm you're a person" and not on "That email and password don't match". The cause, by reading: one `ready` mark serves every form, so the next form waiting in line uses it up. The report's "goes once" holds for one press, which is all its journey tries; Send link went once however often it was pressed. | Running: 32 sign-ins of one to four presses, the same result each time, with a stand-in that takes an answer once, as the vendor says it does. No extra wrong try is counted then | Remember which form has waited (the form itself, not a yes or no) and drop any other that came before the scripts. Let the journey press three times |
| N2 | Low, `main`'s | `session-gate.ts:108`, `(bos)/hr/salary-sheets/[month]/file/route.ts` | Someone signed out who opens a salary sheet's download address signs in and lands on an empty page: the address the app writes keeps the path without its query, and this file needs its query. | Running | Send that person to the month's page, not to the file |
| N3 | Low | `(public)/page.tsx:127` | With officers named, an ordinary email on the landing page breaks before its last letters from 1024 px to somewhere under 1180 px ("privacy@shaktisupreme.exa", "mple"). It is P6 on the other page. | Running, 1024 and 1100 px; whole at 1180 | `xl:grid-cols-4` in place of `lg:` |
| N4 | Low, `main`'s | `components/agents/print-sheet.tsx:9-15` | The assistants' review sheet, printed from the dark theme with backgrounds on, has a black edge round a white sheet. The sheet reads well. The rule is `main`'s; this round only moved its tokens. | Running, two PDFs; that it is `main`'s, by reading | Put `LightOnPaper` in the sheet as well |

#### S1 to S5

| # | Result | How |
|---|---|---|
| S1, the function | **Closed** | My own list, written before I read the builder's: 184 addresses, 19 things that are no text and 20 with another site inside the query or the fragment. None leaves our site or our screens, also when the answer is decoded up to three times. 159 of the 184 are not in the builder's list. 60,000 made at random (seed 744744): no fault. 10,919 answers given to Chromium itself: none leaves |
| S1, wrongly refused | Nothing that matters | Filters, dates, a field twice, Hindi words, a coded space, slash, percent sign or backslash all come back. Only a space or a backslash left uncoded goes to Home, and a browser codes the space |
| S1, the browser | **Closed** | 18 addresses, each with the hidden field put back by hand, for a person already signed in, and on the code page: always Home. Two each with a code and with a backup code, one through the set-up and six through the company switch: always Home. No request left the site. A real address with Hindi words, dates and a fragment came back whole on every way but the switch, where the query was tried and not the fragment |
| The query and the fragment | They do nothing a direct link does not | No screen reads the fragment. A question in Ask's address is not asked. One address under our screens does act when opened: the salary sheet's file, which writes its download to the audit trail; it asks for the same grant as a direct link. A searched word stands in the addresses of `/sign-in` and `/two-factor` and in the referrer sent to our own site only; the server's log did not hold it, and error reports cut the query off (read) |
| S2 | **Closed**, but for N1 | 20 trials: three forms, the check held back or blocked (Send it again only held back), leaving by a link, the logo, the foot's link and the browser's way back. The page was gone in under 0.1 s and nothing was sent, also when the check answered afterwards. Pressed six times while waiting: one form, on all three. One press before the scripts: one form. A check that never answers: refused after 10.4 s, and the next press works |
| S2, no way past the check | Holds | The answer forged, taken out, emptied, doubled with a forged one, and the vendor unreachable: the server refused each |
| S3 | **Closed** | Seven addresses with a field twice, as a list or empty: each opens its page |
| S4 | **Closed** | With the session gone at step 3 the page says so and Sign out leads to sign-in; with a live session it ends it |
| S5 | Left, as decided | `create-auth.ts` is as on `main` |

**The other places that take an address.** I searched for them again and found none the table lacks that takes one from outside. Each verdict is right by reading. The push alert's `sitePath()`: 5 of my 184 pass it and would leave the site, a backslash and also a tab or a line break after the first slash, which the table does not name. Its text is made by `noticeHref()` from a notice's kind and ids, so nobody outside reaches it, and the follow-up stands.

#### P1 to P9

| # | Seen | |
|---|---|---|
| P1 | Closed | Twice the text size, a 70-letter address, after Send it again: 390 px of 390 |
| P2 | Closed | No signal: the cursor is in the first box; two that differ: in the second; too short: in the first |
| P3 | Closed | The glow stands clear of "12" at 768, 820 and 1280 px |
| P4 | Closed | 16 px, and the ways on in one group, at three sizes |
| P5 | Closed | 8 and 12 px of space inside the box, on the public pages and in the app |
| P6 | Closed on the notice | Two, three and four officers, one with a 65-letter email: one in a row at 768, 820 and 1023 px, every ordinary email whole. See N3 for the landing page |
| P7 | Closed | The notice and the codes from the dark theme, backgrounds on and off: dark on white, to the edge of the paper |
| P8 | Closed | The credit's link is as high as its line and underlined |
| P9 | Closed | The region is there and empty before, and the sentence comes into it. Not heard with a real screen reader |

#### The pages, my own scores

22 states looked at beside the drawing, in light and dark, at 1280, 820 and 390 px. axe found nothing in any of them, and no page is wider than its screen, also at 320 px and at twice the text size.

| Point | Landing | Sign in | Forgotten password | New password | The code | The set-up | Privacy notice |
|---|---|---|---|---|---|---|---|
| 1 Tokens and shared parts | y | y | y | y | y | y | y |
| 2 The layout of its kind | N3 | y | y | y | y | y | y |
| 3 One place for actions | y | y | y | y | y | y | y |
| 4 The way in and back | y | y | y | y | y | y | y |
| 5 Plain words and states | y | N1 | y | y | y | y | P10, the adviser's |
| 6 axe, targets, focus | y | y | y | y | y | y | y |
| 7 Weight; Lighthouse | the report's figures; Lighthouse is CI's | the same | the same | the same | the same | the same | the same |
| 8 Journeys and pictures | read, not run; the baselines are lane 800's | the same | the same | the same | the same | the same | the same |
| 9 Beside the drawing | y | y | y | y | y | y | y |
| **10 My score** | **8** | **9** | **9** | **9** | **9** | **9** | **9** |
| What keeps it from 10 | On a phone the day is a long list that says "Done" or "To come" nine times (the kit's); N3 | The real check's look is not proven; N1 | The first step is long, as it names two emails | A leaked password is told only after sending | A lost phone with lost codes needs an Executive | Three things to do on step 3 | The wording, its day and P10 wait for the adviser |

The landing page is at 9 on a computer and a tablet. Its 8 comes from the phone and is under the checklist's 9; the lead has already placed that change in the kit, so I do not hold the slice for it.

#### The lead's merge, `3e5a33a7c`, by reading only

**Nothing is lost.** Of the 35 files the fix round changed, `main` had changed three: `en.json`, SECURITY and the design system. The other 32 are the same to the letter after the merge. In `en.json` all 184 entries the slice changed and all 220 that `main` changed are there, and no entry was changed by both. Ten files of the whole slice were changed on both sides; in nine the slice's change is the same before and after, and the button list of the copy lint holds every key of both. Nothing on the merged branch uses the parts the slice removed. How the pages look with `main`'s newer kit was not seen.

#### What was not checked

- The merged code was not built, run or looked at; everything above was seen at `8099730fa`.
- The journeys, `pnpm test:security`, `js-budget`, and the whole-repository lint and typecheck were not run. The unit tests of the slice's folders were: 214 passed in 16 files.
- The real robot check, the real list of leaked passwords, Lighthouse, a real phone, an authenticator app opening from its link, and a real screen reader.
- A link pressed after the wait, while the server is already answering a sign-in.
- The slot's database (54332) holds the journeys' seed, the check's own people and four invented officers; the journeys and the pictures need a fresh one.

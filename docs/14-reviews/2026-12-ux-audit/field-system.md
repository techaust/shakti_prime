# Visual audit: the field app and the shared system

The area `field-system` of the [visual audit](../../runs/phase7/ux-audit.md): the field app (`apps/field`), then what every web screen is built from (`packages/tokens`, `packages/ui`, charts, icons, motion) and how many ways the same thing is built. A record of 23-12-2026, at commit `018fb2de9`. It changes no code.

**How the field app was looked at.** The repository holds no picture of it, and the cloud has no Android phone or emulator. So the app's own screen code, words, colours and compiled classes were drawn in Chromium at 360 px, with a stand-in for React Native and the app's own test records (`apps/field/src/test/fake-office.ts`): 21 states, each in light, dark, and with the phone's text at 1.3 and 2 times. The tab bar was drawn from the values in expo-router's code. **It is a stand-in, not a phone.** A finding marked *(ran)* was seen or run this way; one marked *(read)* comes from the code alone.

## 1. Summary: the worst five problems, in order

1. **Answers and signer names typed for one job appear in the next job opened,** and are saved there, on screens that do not name the job (F1, F2).
2. **The camera shows no picture:** its box has no height, so selfies, site photos, checklist photos and receipts are taken blind (F3).
3. **Back from a job's work goes to Today, not to the job,** and leaving a claim drops it without a word (F4, F5).
4. **Actions have no fixed place on the web:** 325 of 848 buttons sit loose in the page and 44 in the page header; none of the 12 settings pages uses the header's place (S1).
5. **The same thing is built many ways on the web:** 106 card styles, 11 heading styles, at least 6 kinds of tabs and 14 copies of the label-and-value list, because the shared kit has none of these parts (S2 to S6).

## 2. The screens and their scores

"Pictures" below: the repository has **none** of any field screen, in light, dark or large text. Every field screen is reached by any signed-in role, and none has a page-weight limit in `apps/web/js-budget.json`, which covers the web only.

### 2.1 The field app

| Screen | Kind; follows others of its kind | Main action obvious | How it is reached | Empty, loading, error | Targets and large text | Score | The one change that raises it most |
|---|---|---|---|---|---|---|---|
| Sign in (`screens/sign-in-screen.tsx`) | Form; yes | Yes | The app's start | Error *(read)*; loading: a spinner in the button | Fine | 6 | Say what to do about a forgotten password |
| Unlock and choose a PIN (`screens/unlock-screen.tsx`) | Form; yes | Yes | After sign-in, or after 5 minutes away | Wrong PIN *(read)* | Fine | 6 | Say what to do about a forgotten PIN |
| Update needed (`screens/update-screen.tsx`) | Notice | Yes | Shown when the version is too old | Not applicable | Fine | 8 | Nothing large |
| Today (`jobs/today-screen.tsx`) | List | Yes, tap a job | Tab | Empty and no signal seen; loading looks empty | Fine; tab labels cut at 2 times | 6 | Directions and the visit's work on the row |
| Job (`jobs/job-screen.tsx`) | Detail | **No** | Today | Job missing *(read)* | Step name breaks at 2 times | 4 | Put the work of the open step first |
| Site survey (`jobs/survey-screen.tsx`) | Form | **No**, two main buttons | Job | Submitted state not seen | 3,343 px long at 2 times | 3 | Start clean for each job, and name the job |
| Checklist (`jobs/checklist-screen.tsx`) | Form | Yes | Job | None and sent states *(read)* | Fine | 4 | Mark the unanswered item |
| Material (`jobs/material-screen.tsx`) | List | Yes | Job | None *(read)* | Fine | 5 | Show the state as a label, not grey text |
| Customer's signature (`jobs/signature-screen.tsx`) | Form | Yes | Job | Errors *(read)* | Needs drawing | 4 | Name the customer and the job above the pad |
| Check in (`screens/check-in-screen.tsx`) | Form | **No**, does nothing until a photo is taken | Tab | No position seen | Fine | 3 | Give the camera its height, then one button for the next step |
| My expenses (`screens/expenses-screen.tsx`) | List | Yes | Tab | Empty seen | Fine | 5 | Say which company |
| Expense claim (same file) | Form | Yes, but between five others | My expenses | Problems *(read)* | 2,065 px long at 2 times | 3 | Keep what was typed on leaving |
| Changes to check (`screens/conflicts-screen.tsx`) | List | Yes | Tab, with a count | Empty seen | Fine | 6 | Name every kind of change |
| Settings (`screens/settings-screen.tsx`) | Settings | Yes | Tab | Not applicable | Fine | 6 | Add the light, dark and high-contrast choice |

Heights in px at text size 1, 1.3 and 2, where a phone shows 800: job 1,567, 1,801, 2,623; survey 1,803, 2,133, 3,343; claim 1,309, 1,409, 2,065; changes to check 953, 1,126, 2,031. No screen scrolls sideways, and no button or box is under 44 px high.

### 2.2 The shared system

| Part | What it is | Score | The one change that raises it most |
|---|---|---|---|
| Colour tokens (`packages/tokens`) | Generated, one source, all contrast pairs pass in the four variants shown on `/design` | 9 | Fail the check on a class name no token makes (S9) |
| Type tokens | Defined well, hardly used | 5 | Use the roles instead of Tailwind's sizes (S7) |
| Buttons, fields, dialogs, sheets, menus, messages (`packages/ui`) | Steady, tested, themed | 8 | Add the missing parts (S2) |
| Table (`packages/ui/src/data-grid.tsx`) | Strong on a desktop | 7 | Sorting on a phone (S10) |
| Page header (`apps/web/src/components/shell/page.tsx`) | Good, but its action place is used by 39 of 134 pages | 5 | Make it the only place for a page's own actions (S1) |
| Empty, loading and error states | Parts exist, not always used | 5 | An empty state with its next step (S11) |
| Charts | None in the product but one pump curve | 3 | One chart part for the reports and the home page (S14) |
| Icons | One library, no rule for size or use | 6 | One size per place, one name per icon (S15) |
| Motion | Short, from tokens, off for people who ask for less | 9 | Nothing large |
| `/design` page | The kit in four themes | 7 | Take it out of the staff menu (S16) |

`/design` has all three pictures and a limit of 246 kB in `apps/web/js-budget.json`, met at 245.4 kB when last measured.

## 3. Findings

### 3.1 The field app

| No. | Severity | Where it shows | What a person would struggle with |
|---|---|---|---|
| F1 | **High** *(ran)* | [picture](pictures/field-system-survey-carried.png); `jobs/survey-screen.tsx:66,73`, `jobs/signature-screen.tsx:121,123`, `jobs/checklist-screen.tsx:42-47` | An engineer types 120 m for one job, goes back and opens the next job's survey: 120 is already there, and Save files it under the wrong job. The signer's name carries over in the same way; the drawn signature and checklist answers are kept the same way *(read)*. See the note below. |
| F2 | **High** | [picture](pictures/field-system-survey-carried.png) | The survey, checklist, material and signature screens never say which job or customer they are for, so nobody can notice F1 or a wrong tap. |
| F3 | **High** *(ran)* | [picture](pictures/field-system-camera.png); `capture/device.tsx:46` | The camera's picture has no height (measured 0), because `h-80` does not exist in the app's sizes, so the person presses "Take the photo" without seeing what it takes. All five uses share this: check-in, survey, checklist, arrival and receipt. |
| F4 | **High** *(ran)* | `apps/field/app/_layout.tsx` (`AppTabs`) | Back from a survey, checklist, material or signature opens Today instead of the job, on the button and, by the same router, the phone's own Back, so each task means finding the job again. |
| F5 | **High** *(read)* | `screens/expenses-screen.tsx:228-235` | "Back to my claims" drops a claim that was not saved, receipts and all, with no question. |
| F6 | **High** *(read)* | `screens/expenses-screen.tsx:56,254` | A claim always goes to the first company, which the screen neither names nor lets the person change, so a person who works for two files it in the wrong one. |
| F7 | Medium *(read)* | `screens/check-in-screen.tsx:55-59` | The position is found once, when the screen first opens. A person who checks in at the office and opens it again at a site, with the app never away for 5 minutes, sends the old place. The survey, checklist, material and signature screens do the same with a photo's place. |
| F8 | Medium | [picture](pictures/field-system-tab-bar-dark.png); `apps/field/app/_layout.tsx` (`AppTabs`) | In dark the menu at the bottom stays a white bar in another blue, which glares at night, and all five tabs show the same "missing icon" triangle, so they are told apart only by 10 px words. |
| F9 | Medium *(ran)* | [picture](pictures/field-system-large-font.png) | With large text four of the five tab names are cut ("Che…", "Exp…"), a step's name breaks in the middle of the word beside Mark done (`jobs/job-screen.tsx:130-161`), and a button's second line starts at the left. |
| F10 | Medium | [picture](pictures/field-system-job.png); `jobs/job-screen.tsx:165-200` | "Work at the site", which the engineer came for, is at the bottom of two screens of scrolling, and no step leads to its own work. |
| F11 | Medium | `jobs/job-screen.tsx:63` | All eight buttons of the job look alike, Back included, so nothing says what to do next. |
| F12 | Medium *(read)* | `screens/check-in-screen.tsx:72`, `jobs/survey-screen.tsx:275`, `screens/expenses-screen.tsx:249` | Check in, Submit survey and New claim do nothing and say nothing when something is missing; the app's button has no "not yet" look. |
| F13 | Medium *(ran)* | `screens/check-in-screen.tsx:72` | With location off a person cannot check in at all, though the design says a check-in is never refused for its place. |
| F14 | Medium | `screens/check-in-screen.tsx` | Check in and Check out are always both there, and nothing says whether the person is already in. |
| F15 | Medium *(read)* | `jobs/checklist-screen.tsx:103-112,226` | "Answer every item before you send it" does not say which item, and shows for a number outside its limits too. No box in the app can carry its own error. |
| F16 | Medium | [picture](pictures/field-system-claim.png); `screens/expenses-screen.tsx:37,141,271`, `jobs/job-screen.tsx:106` | Dates read 2026-11-28 on jobs and claims, "28 Nov 2026, 11:30 am" on changes to check, and must be typed year first; the rule is DD-MM-YYYY and 24 hours. There is no date picker. |
| F17 | Medium *(ran)* | `screens/expenses-screen.tsx:172-183`, `screens/check-in-screen.tsx:147-156` | Two jobs of one customer read exactly the same in Check in and in a claim, so the person guesses. |
| F18 | Medium | `jobs/survey-screen.tsx:258-285` | The survey has two main buttons, and what is still missing is one paragraph of nine names at the end instead of a mark on each box. |
| F19 | Medium | `screens/check-in-screen.tsx:12-35` | A choice shows it is picked only by a pale tint and border, with no mark, which is hard to see in the sun. |
| F20 | Medium *(read)* | `apps/field/src/theme.tsx`, `docs/08-design-system.md` §2.1, §7 | The high contrast meant for field phones, and the person's own light or dark choice, are not in the app. |
| F21 | Medium *(ran)* | `sync/describe.ts:195,202-208` | A clash on a finished step reads "Yours: Done. At the office: Done", which gives nothing to compare. A check-in or claim that was refused reads "A change you made" *(read)*. |
| F22 | Medium *(read)* | `jobs/signature-screen.tsx` | A customer who cannot draw with a finger has no other way to accept (WCAG 2.5.7). |
| F23 | Medium *(read)* | `jobs/job-screen.tsx:113-159`, `screens/expenses-screen.tsx:197-203` | Mark done, Mark visit done, Remove this spend, a survey photo's removal and Clear act at once, with no question and no undo. |
| F24 | Medium *(read)* | `jobs/today-screen.tsx`, `capture/records.ts` | Until the phone has read its records, Today says nothing is planned, which a person can take as true. |
| F25 | Low | `jobs/job-screen.tsx:81-85` | The map point is shown as two raw numbers nobody at a site uses. |
| F26 | Low *(read)* | `screens/expenses-screen.tsx:270-274` | A total has no lakh commas (₹124750.00). |
| F27 | Low | Job, material and claim rows | States are plain grey text, not the coloured labels of the web. |
| F28 | Low *(read)* | `screens/sign-in-screen.tsx`, `screens/unlock-screen.tsx` | No logo, no "show password", and nothing on a forgotten password or PIN. |
| F29 | Low | `components/ui.tsx`, `jobs/parts.tsx` | The app's font is not loaded, hints sit above the box where the web puts them below, and the empty state and the card are written again by hand on several screens. |

**Note on F1.** The job screens are hidden tabs, and the router keeps one copy of each for every job (the real router was run: the second job got the same screen key). In the stand-in, a survey answer typed for job A was then saved under job B, and both jobs' surveys left the phone with **the same survey id**; the office stores a survey under the id the phone gives (`packages/domain/src/commands/projects/survey.ts:77`), so the second job's survey would probably be refused (not run). The copies are cleared when the app locks, after 5 minutes away. It is a fault in the program rather than a matter of looks, and needs its own fix before the redesign.

**What is good and should stay:** every target is 44 px or more, nothing scrolls sideways, the words are plain, the notices about no signal are clear, and the app says what is still waiting to be sent.

### 3.2 The shared system

Counts are of `apps/web/src` without tests and the `/design` page.

| No. | Severity | Where it shows | What a person would struggle with |
|---|---|---|---|
| S1 | **High** | The count in 3.3; `components/shell/page.tsx` | A person must look for the button on every page, since there is no one place for it: 146 are in loose rows at the left, 18 at the right, 161 alone in the column, 44 in the page header. All 12 settings pages keep theirs in the page body. |
| S2 | Medium | `packages/ui/src` | The kit has no section or card, tabs, notice, label-and-value list, tick box, radio button, switch, number tile, plain table, steps or chart, so each page makes its own and they differ. The page header exists, but in the web app. |
| S3 | Medium | 106 different class lists; for example `projects/handover-panel.tsx`, `customers/account-screen.tsx` | Boxes differ in corner, padding and background from page to page, so what belongs together is not clear at a glance. |
| S4 | Medium | `components/procurement`, `components/inventory`, `components/catalogue` tabs; `leads/view-switch.tsx:12`; `warranty-list-screen.tsx:19`; `schedule-screen.tsx:379` | Switching a view looks like tabs, a pair of buttons, chips or a joined bar, by page. |
| S5 | Medium | `price-master-screen.tsx:514`, `duplicates-screen.tsx:82`, `components/procurement/orders-screen.tsx:109`, `make-dispatch.tsx:39`, `flow-choice.tsx:37`, `/procurement/receipts` page:61 | A choice that is on looks like the main button, so the page seems to have two or more main actions. |
| S6 | Medium | 90 `text-h3`, 32 `text-h2`, 31 `text-lg` and 8 more | The same level of heading has 11 sizes and weights, so long pages have no clear order. |
| S7 | Medium | `text-sm` 717 times in 223 files; `text-body` never | The page's rule for 15 px text on a phone is undone almost everywhere by a fixed 14 px. |
| S8 | Medium | Settings pages: 9 detail, 2 form, 1 full width; most admin pages full | Settings change width and layout from one page to the next. |
| S9 | Medium | `packages/ui/src/uploader.tsx:227`; `voice-screen.tsx:491`, `ask-screen.tsx:345,372`; `order-payments-panel.tsx:117`, `webhooks-health.tsx:137` | Three class names no token makes (`bg-surface-sunken`, `bg-surface-muted`, `text-h4`; none is in the built CSS): the upload bar has no track, a person's own words in Ask and Voice have no tint, and two headings look like body text. No check catches this, and it is the cause of F3 too. |
| S10 | Medium | `packages/ui/src/data-grid.tsx:128` | On a phone a list cannot be sorted, since only the table's header sorts, and the tick boxes are 16 px, under the 24 px of WCAG 2.5.8 where the space around them is taken. |
| S11 | Medium | 155 empty states against about 81 plain grey lines; 3 or 4 carry an action | An empty page says there is nothing and not what to do, though the rule is one sentence and one action. |
| S12 | Medium | 28 files with a hand-made `<table>`, 15 of them with no phone form (order, dispatch and return sheets among them) | On a phone these tables scroll sideways while the others turn into cards. |
| S13 | Medium | 533 `FailureMessage`, one `error.tsx` | A list that fails to load gives a sentence and no "Try again". |
| S14 | Medium | `components/catalogue/item-sheet.tsx` | There are six chart colours and no chart, so every report and the home page is read number by number. |
| S15 | Low | 22 files | Icons come in 7 sizes, one has two names (`TriangleAlert`, `AlertTriangle`), and most buttons have none, so an icon carries no meaning. |
| S16 | Low | `apps/web/src/nav.ts:835` | Every signed-in person has "Design preview" in the menu: a page of colour codes with nothing to do on it. |
| S17 | Low | 103 `loading.tsx`, one shape; 15 of 130 pages have none | A form or a board loads as a list and then jumps. Whether each of the 15 is on purpose was not checked. |
| S18 | Low | 8 looks of notice boxes; 12 looks of `role="status"` | A warning on one page looks like a note on another. |
| S19 | Low | `components/form.tsx`, `components/form-button.tsx` | The public and account pages have their own buttons and fields beside the kit's; another 15 buttons, 44 tick boxes and 11 radio buttons are plain HTML. |
| S20 | Low | `components/procurement`, `components/inventory`, `components/catalogue` | The same tab bar is copied in three files and the same chip style in three more. |

### 3.3 The same thing, built more than one way

| Thing | The usual way | Other ways found |
|---|---|---|
| Page | `Page`, in 134 files: 51 detail width, 7 form, 2 full by choice, the rest full by default | Settings pages in 3 widths |
| Page header | `Page` with its title | 95 of the 134 put no action there |
| Section heading | `text-h3` (90) | 10 more styles of `h2`; 12 of `h3` |
| Card or section | None in the kit | 106 class lists; local `Section`, `Panel` or `Card` in 6 files |
| Action row | `DialogFooter` (225 buttons), `Page` actions (44), `Field` actions (40) | 325 loose buttons; 92 in a table or list row; 54 in a grid row; 33 in a heading row; 39 elsewhere in kit slots or sheets; 52 class lists for a row |
| Button variant | Secondary 461, main 247, ghost 67, danger 31, link 12, and 30 that switch | About 28 files hold two or more main buttons outside a dialog (`projects/subsidy-panel.tsx` 5; not always shown together) |
| Table | `DataGrid`, 92 times in 68 files | 31 hand-made in 28 files, with at least 3 header looks |
| Phone list | `DataGrid`'s own cards | `CardList` in 12 files |
| Label and value | None in the kit | At least 14 local copies; `<dl>` in 51 files |
| Tabs, view or company choice | None in the kit | At least 6 looks |
| Empty | `EmptyState`, 155 times in 109 files | About 81 plain lines |
| Loading | `ScreenSkeleton` in 103 `loading.tsx` | 6 heights of inline bars; none on 15 pages |
| Error | `FailureMessage`, 533 times in 329 files | `FormError` 10, `role="alert"` 29, `notFound()` in 5, and some reads that show nothing |

The buttons were counted by reading each file's syntax tree (848 in 612 files); the class lists by text search, so those counts can be off by a few.

## 4. Actions

Every signed-in role sees every action of the field app: its screens check no role, and the office refuses what a role may not do once the change is sent. "Main" is the filled button.

| Screen | Action | Where it sits | Look |
|---|---|---|---|
| Sign in | Sign in | Under the boxes | Main |
| Unlock, choose a PIN | Continue; Use fingerprint | Under the box | Main; secondary |
| Update needed | Open the Play Store | Under the text | Main |
| Today | A visit or job row | The list | Row |
| Job | Back | First on the page | Secondary |
| Job | Directions | In the site card | Secondary |
| Job | Mark visit done; Mark done | In the visit's card; in the step's row | Secondary |
| Job | Site survey; Checklist; Material; Customer's signature | The end of the page | Secondary |
| Survey | Back; Save answers; Take a photo and Remove; Submit survey | Top; middle; the end | Secondary; main; secondary; main |
| Checklist | Back; Take a photo; Send for sign-off | Top; in the item; the end | Secondary; secondary; main |
| Material | Back; Record arrival | Top; in the delivery's card | Secondary; main |
| Signature | Back; Clear; Accept | Top; under the pad; the end | Secondary; secondary; main |
| Check in | Find me again; Take your photo; Check in; Check out | In the place card; the end | Secondary; secondary; main; secondary |
| Camera, on five screens | Take the photo; Cancel | Under the missing picture | Main; secondary |
| My expenses | New claim; a draft's row | Above the list; the list | Main; row |
| Claim | Add or retake the receipt photo; Remove this spend | In the spend's card | Secondary |
| Claim | Add a spend; Send for approval; Save for later; Back to my claims | The end, in one column | Secondary; main; secondary; secondary |
| Changes to check | OK; Send mine again; Keep the office's | In the change's card | Secondary; main; secondary |
| Settings | Send now; Sign out; Turn on alerts, while they are off | In each panel | Secondary |
| `/design` (web) | Show dialog, side sheet, message, menu, page finder; the table's samples | In the preview | Samples only, for every role |

The web's own actions are listed screen by screen in the other areas' audits; this one counts where they sit (3.3).

## 5. What each role comes to do

| Role | Tasks, most frequent first | Evidence |
|---|---|---|
| Field Engineer | 1. See today's visits and get there. 2. Check in and out. 3. Do the visit's work: survey, checklist, photos. 4. Mark the visit or step done. 5. Record material's arrival. 6. Take the customer's signature. 7. Claim expenses. 8. Settle a clash. | FLD-01 and FLD-02; [phase 4 design](../../03-roadmap-appendix/phase4.md) §8.4, §8.5; `packages/db/seeds/role-permissions.ts`: `projects.read`, `projects.write`, `inventory.dispatch.arrive`, `inventory.stock.move`, `hr.attendance.record` and `finance.expense.submit`, all `own`. **The order is a guess** |
| Project Manager, General Manager | Check in, claim expenses, look at a job at the site | The same two `own` grants; `projects.read` and `projects.write` for the company. That they use the app and not the web is a guess |
| Every other staff role | Check in and out; claim expenses | HR-01 and FIN-07; both grants are held by all 11 staff roles, and the web has My expenses too. How often is a guess |
| The person building or checking screens | Look at a part of the kit in the four themes on `/design` | The page asks for no permission (`apps/web/src/nav.ts:835`); no requirement names staff as its users |

Two tasks of FLD-01 have no screen: recording leftovers (the design kept it for the leftover stock work, and no file of the app mentions it), and a list of what the person has already checked in.

The order of the day is Today, Check in, the visit's work, Mark done; the app spreads it over two tabs and three levels, and Back (F4) breaks it at each return.

## 6. What was not seen, and why

- **A real phone.** No Android build, emulator or device: so not the Roboto letters, the keyboard over a box, the phone's own Back, TalkBack, the real camera, permission questions, or speed. F3 and F4 should be confirmed on a phone first; both rest on the app's compiled classes and the real router code.
- **States of the field app not drawn:** a submitted survey, a sent or returned checklist, a claims list with rows, a photo on its way, the alerts panel, the newer-version notice, wrong password and wrong PIN. They were read in the code only.
- **Checklists in F1:** the test with two jobs did not show a second job with a checklist to fill, so that part is read, not run.
- **The whole web, picture by picture:** the other eleven areas open those. Here only `/design` was opened: `apps/web/e2e/__screenshots__/desktop-light/admin.spec.ts/design.png`, `apps/web/e2e/__screenshots__/desktop-dark/admin.spec.ts/design.png` and `apps/web/e2e/__screenshots__/phone/admin.spec.ts/design.png`. The web app was built, to check its CSS, and not started.
- **The published interface rules** of the `web-design-guidelines` skill are fetched from a site a builder may not reach, so WCAG 2.2 AA and the [design system](../../08-design-system.md) were used instead.
- **Pictures kept here:** six, all from the stand-in and cut so that no customer or person shows: [camera](pictures/field-system-camera.png), [claim](pictures/field-system-claim.png), [job](pictures/field-system-job.png), [large text](pictures/field-system-large-font.png), [survey](pictures/field-system-survey-carried.png) and [tab bar in dark](pictures/field-system-tab-bar-dark.png).

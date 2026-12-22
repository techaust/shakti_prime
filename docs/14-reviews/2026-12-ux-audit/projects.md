# Visual audit: projects

Projects, the project page with every tab, the visit schedule, documents to check, subsidy approvals and the maintenance contracts. Looked at on 23-12-2026 for the design proposal ([the brief](../../runs/phase7/ux-audit.md)). It proposes nothing to build and changes no code.

**Contents:** [Summary](#1-summary) · [Screens](#2-screens-and-scores) · [Findings](#3-findings) · [Actions](#4-actions) · [What each role comes to do](#5-what-each-role-comes-to-do) · [Not seen](#6-what-i-did-not-see)

## 1. Summary
The worst five, in order:
1. **A PM Surya Ghar project cannot be given a visit.** Its page offers "Book a visit", but the list it opens never holds the project, and no other screen books one (P1).
2. **The form that files a customer's paper arrives filled in wrongly.** Sent as it stands, it is refused with a sentence that does not say which field is wrong (D1).
3. **On a phone, the button that books a visit is off the screen,** and so is the state of each subsidy approval (V1, S1).
4. **The day view of the visit schedule never says which day it shows,** and each visit's words run outside its box (V2, V3).
5. **A project cannot be searched for,** by number or by customer, and the list does not say which project is late or what it waits for (L1, L2).

Close behind: actions that end a project for good look like every other button, and one is named as something smaller (A1, A2).

## 2. Screens and scores
Score: 1 to 10, as the screen is today. Weight: the page's limit and its last measured size in `apps/web/js-budget.json`. "Pictures" says what the repository holds in light, dark and phone.

| Screen | Kind | Score | The one change that would raise it most | Weight, kB | Pictures |
|---|---|---|---|---|---|
| Projects, `/projects` | List | 5 | Search, and a column for what the project waits for and since when | 242 / 241.0 | All three, as the engineer only (one row); I took the manager's |
| Project page, the part above the tabs | Detail | 5 | The customer's name first, and one clear next action | 243 / 242.0 (all tabs) | All three |
| Steps tab | Checklist | 6 | Each step's day, person and what still blocks it | as above | All three |
| Survey tab | Read-only record | 5 | Show the photos, not a list named "Photo 1, Photo 2" | as above | All three |
| Documents tab | List | 4 | Show the papers already filed, not only the missing ones | as above | All three |
| Subsidy tab | Workflow | 5 | One line of the ten stages, with only the current one open | as above | All three |
| Quality checks tab | Form and review | 7 | Photos beside the answers they prove | as above | All three |
| Costs tab | Figures and list | 6 | Three figures that matter, the rest smaller | as above | All three |
| Handover tab | Record | 6 | One "Open the kit", and why a kit was not sent | as above | All three |
| Visit schedule: Board | Board | 4 | Say the day, and give each visit room for the customer's name | 231 / 230.5 (all tabs) | Day view in all three; week not pictured, I took it |
| Visit schedule: Waiting for a visit | List | 5 | Cards on a phone, with the button on them | as above | Missing; I took all three |
| Visit schedule: Time away | List | 6 | Ask before removing | as above | All three |
| Visit schedule: Crews | List | 7 | Put the empty state's action inside it | as above | Missing; I took the empty state in all three |
| Documents to check | Work queue | 5 | Fill in the filing form correctly, with the paper in view | 219 / 218.5 | All three |
| Subsidy approvals | Work queue | 5 | Cards on a phone, and what the reader must do in each row | 199 / 198.0 | Missing; I took all three |
| CMC register | List | 7 | Name it "Maintenance contracts" | 224 / 223.4 | All three |

**Weight:** every page is within about 1 kB of its limit, so anything added to these screens needs room made first.

**Pictures of my own,** in `pictures/`:

| File | Shows |
|---|---|
| [projects-list.png](pictures/projects-list.png) | The manager's list, light |
| [projects-surya-ghar-steps.png](pictures/projects-surya-ghar-steps.png) | A Surya Ghar project's first tab, light |
| [projects-visit-queue-phone.png](pictures/projects-visit-queue-phone.png) | Waiting for a visit, phone |
| [projects-visit-dialog-phone.png](pictures/projects-visit-dialog-phone.png) | The visit form over it, phone |
| [projects-file-dialog.png](pictures/projects-file-dialog.png) | The filing form refused as it was filled in, light |
| [projects-subsidy-queue.png](pictures/projects-subsidy-queue.png), [-dark](pictures/projects-subsidy-queue-dark.png), [-phone](pictures/projects-subsidy-queue-phone.png) | Subsidy approvals |

**Repository pictures opened,** each in `desktop-light`, `desktop-dark` and `phone` under `apps/web/e2e/__screenshots__/`:
- `projects.spec.ts`: `project-page`, `projects-engineer`, `project-page-engineer`, `project-hold-dialog`
- `subsidy.spec.ts`: `subsidy-tab`, `subsidy-return-dialog`; `discom-packs.spec.ts`: `discom-packs-card`
- `schedule.spec.ts`: `schedule-board-day`, `schedule-visit-clash`, `schedule-time-away`; `visits.spec.ts`: `visit-assistant-proposal`, `visit-book-from-free-times`
- `document-collection.spec.ts`: `documents-to-check`, `project-documents`
- `project-handover.spec.ts`: `project-handover`, `project-handover-before`, `cmc-register`
- `qc-costs.spec.ts`: `qc-waiting`, `qc-engineer`, `qc-form`, `costs-tab`, `costs-form`; `job-costs.spec.ts`: `job-costs-tab`
- `field-jobs.spec.ts`: `field-survey`, `field-signature`

## 3. Findings
**High:** a person cannot do the task, or does the wrong thing. **Medium:** slow, confusing or inconsistent. **Low:** finish. Paths are under `apps/web/src/`; `project page` is `app/(bos)/projects/[entityId]/[projectId]/page.tsx`.

### Actions that end or change a project
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| A1 | High | `components/projects/subsidy-panel.tsx:206`, `messages/en.json:12400` | "Cancel subsidy steps" cancels the whole project for good, and a person learns that only from one sentence in the dialog, whose button repeats the smaller name. |
| A2 | Medium | [project page picture](../../../apps/web/e2e/__screenshots__/desktop-light/projects.spec.ts/project-page.png), `components/projects/project-actions.tsx:126`, `:228` | "Cancel project" cannot be undone, yet it looks the same as "Put on hold" beside it, and its last button is the ordinary blue one, while rejecting a paper elsewhere in the area is red. |
| A3 | Medium | `project-page`, `project-page-engineer`, `subsidy-tab` | The page's buttons sit at the right when there are one or two and drop to the left under the heading when there are four, so they move from project to project. |
| A4 | Medium | `project-page` | "All projects" is a way back, but it looks like the first of four actions. |
| A5 | Medium | `components/projects/milestones-panel.tsx:80`, `docs/state-machines/project-standard.md` | "Mark done" acts on one press with no question, and no action takes a step back, so a slip stays on the record. |
| A6 | Medium | `components/schedule/away-panel.tsx:109` | "Remove" deletes a person's time away on one press, and the day becomes free for booking again. |
| A7 | Low | `project-hold-dialog`, `subsidy-return-dialog`, `project-actions.tsx:188` | "Write the reason" stays in red after the reason is typed; the quality check form clears its message (`qc-panel.tsx:518`). |
| A8 | Low | `project-hold-dialog` and the area's other dialogs | The button that leaves a dialog is called "Keep the project", "Go back", "Back", "Cancel" or "Keep as it is"; on the hold dialog "Keep the project" answers a question nobody asked. |

### Projects list
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| L1 | High | [projects-list.png](pictures/projects-list.png) | Someone holding a phone call cannot find the caller's project: the list has no search, and typing a project's number in the top bar's search answers "Nothing matches that" (tried; `packages/contracts/src/dto/search.ts:54` lists no projects). |
| L2 | Medium | [projects-list.png](pictures/projects-list.png) | Nothing shows which project is late, what it waits for or when the next visit is, so a manager opens projects one by one to find the day's work. |
| L3 | Medium | `components/projects/projects-screen.tsx:138` | A PM Surya Ghar project shows a fixed sentence in place of its stage, so the list cannot say where it stands or be filtered by it. |
| L4 | Medium | [projects-list.png](pictures/projects-list.png), `projects-screen.tsx:221` | The only blue button is "Show projects", which a person must press after every filter; the schedule's company field acts at once. |
| L5 | Medium | `projects-engineer`, phone | On a phone the filters fill the first screen (the first project starts 576 px down) and 50 projects make a page 13,700 px long. |
| L6 | Medium | [projects-list.png](pictures/projects-list.png) | The project's number leads and breaks over two lines; the customer, whom people know, comes second in lighter type. |
| L7 | Low | [projects-list.png](pictures/projects-list.png) | With "Any status" as the start, finished and cancelled projects share the list with live ones. |
| L8 | Low | Empty list, seen at `/projects?state=cancelled` | "No projects match" gives no button to clear the filters inside it. |
| L9 | Low | Blueprint §11.1 | The blueprint names a board of projects; there is only the list. |

### Project page, above the tabs
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| P1 | High | project page `:477`, `packages/domain/src/queries/projects/schedule-board.ts:314` | A PM Surya Ghar project shows "Book a visit", but a visit needs an open step and these projects are made with none, so the project is never in the list it leads to (tried: not there) and nobody can book its survey or installation. |
| P2 | Medium | project page `:481` | For any project the link opens the whole waiting list without choosing the project, so the person looks for the number again; a project whose step already has a visit is not in that list at all. |
| P3 | Medium | `project-page` | The page never says whether a visit is booked, who is coming or when. |
| P4 | Medium | `project-page`, phone | The heading is a document number and the customer is a small link under it, so two open projects are told apart only by digits. |
| P5 | Medium | `project-page`, phone | The tabs begin 400 px down on a desktop and 700 px down on a phone, where they also break over two rows; the day's action is below them. |
| P6 | Medium | [projects-surya-ghar-steps.png](pictures/projects-surya-ghar-steps.png) | A Surya Ghar project's first tab, Steps, says "This project has no steps", under a sentence about "this checklist" when none is on screen. The Subsidy tab, where the work is, is fourth. |
| P7 | Low | project page `:60` | Every project's browser tab is titled "Projects", so several open ones cannot be told apart. |
| P8 | Low | `project-actions.tsx:332` | "People on the project" is a long list of names with small boxes and no role or search, so a manager must know who is an engineer. |
| P9 | Low | Opened with a wrong link | A project that is not there answers "We couldn't find this screen" with a button to Home only, not back to Projects. |

### The tabs
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| T1 | Medium | `project-documents`, `components/documents/project-documents.tsx` | The Documents tab lists only missing papers: the filed ones cannot be seen, opened or added here, and nothing points to the customer's page where they are. |
| T2 | Medium | `components/documents/project-documents.tsx:55` | "Check documents" opens the whole queue without this project or its company chosen. |
| T3 | Medium | `subsidy-tab` | The Subsidy tab is 2,146 px long on a desktop and 3,062 px on a phone, shows each stage's needed papers twice, and never shows the ten stages as one line, so a person cannot see how far there is to go. |
| T4 | Medium | `subsidy-tab`, `messages/en.json:12329` | "The next step is an approval above" points the wrong way: the approvals are below it. |
| T5 | Medium | `subsidy-tab`, `discom-packs-card` | "Send for approval" comes before "Prepare the pack", though the pack is what gets sent. |
| T6 | Medium | `subsidy-tab` | Recording an approval does not ask its day; the person must then type it again in the details form further down. |
| T7 | Medium | `field-survey`, `qc-waiting` | Survey and quality photos are buttons that open one at a time in a new tab, so whoever signs off cannot compare the photos with the answers. |
| T8 | Medium | `job-costs-tab` | Costs opens with eleven boxes of equal weight, and on a phone they fill the screen before the first charge; a loss looks the same as a profit. |
| T9 | Low | `project-handover` | "Open the kit" is the main button twice on one screen, and "Not sent" gives no reason. |
| T10 | Low | `qc-waiting` | "Checklist version 1" means nothing to the person signing. |
| T11 | Low | `handover-panel.tsx:331`, `subsidy-panel.tsx:245`, `qc-panel.tsx:149`, `survey-panel.tsx:79`, `components/finance/job-costs-tab-summary.tsx:26` | The same level of heading has five sizes across the tabs, and Steps has no heading, so the tabs feel like different programs. |
| T12 | Low | project page `:516`, `handover-panel.tsx:339`, `subsidy-panel.tsx:825` | The label-and-value pair is built three times, so spacing drifts between the tabs. |

### Visit schedule
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| V1 | High | [projects-visit-queue-phone.png](pictures/projects-visit-queue-phone.png), [projects-visit-dialog-phone.png](pictures/projects-visit-dialog-phone.png), `components/schedule/queue-panel.tsx:32` | On a 400 px phone "Book a visit" starts at 424 px, off the screen, with nothing to hint at it; the table also widens the whole page, so the visit form is cut at the right edge. |
| V2 | High | [schedule-board-day](../../../apps/web/e2e/__screenshots__/desktop-light/schedule.spec.ts/schedule-board-day.png), `components/schedule/schedule-screen.tsx:60` | The day view on a desktop shows hours but no date anywhere, so after pressing "Next day" twice a visit can be dropped on the wrong day. |
| V3 | Medium | [schedule-board-day](../../../apps/web/e2e/__screenshots__/desktop-light/schedule.spec.ts/schedule-board-day.png), `board-grid.tsx:255` | In the day view a visit's number, village and state run outside its box (101 px of words in 57 px), and the box has the same size for one hour or six. |
| V4 | Medium | `schedule-board-day`, `board-grid.tsx:287` | A visit names the project's number and village but never the customer. |
| V5 | Medium | `board-grid.tsx:279`, `:285`, `:292` | On a desktop a clash is an amber edge and a 12 px triangle, with its words only for screen readers; `docs/08-design-system.md` asks for the danger colour. |
| V6 | Medium | `schedule-board-day` | The visits still to book are in another tab, so they cannot be dragged on to a day, although the design places them at the board's right. |
| V7 | Medium | `schedule-screen.tsx:211` | There is no way to jump to a date: a visit six weeks away takes six presses. |
| V8 | Medium | Slot details, seen | A visit's details have no link to its project, no phone number and no directions, so the person booking leaves the board to find them. |
| V9 | Medium | `visit-book-from-free-times`, `components/schedule/visit-form.tsx:265` | Free times look like plain text, and the one chosen is not marked. |
| V10 | Medium | [projects-visit-dialog-phone.png](pictures/projects-visit-dialog-phone.png) | "Propose visit" and "Book visit" sit together and nothing says that only the second tells the customer. |
| V11 | Low | Board on a phone, seen | A phone is told to "Drag a visit", though it has no grid, and lists every engineer with "No visits." |
| V12 | Low | [projects-visit-dialog-phone.png](pictures/projects-visit-dialog-phone.png) | Times read "09:30 AM" in the form and "09:30" everywhere else. This was in Chromium set to English (India); another browser may differ. |
| V13 | Low | `messages/en.json:11508` | "Proposed by the Project Orchestrator" is an internal name. |

### Documents to check
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| D1 | High | [projects-file-dialog.png](pictures/projects-file-dialog.png), `components/documents/document-queue.tsx:327` | "Filed as" always starts on the first paper asked for, whatever the paper is: an agreement is offered as an electricity bill, and pressing the button answers "Some details don't fit together", naming neither field (tried). The catalogue has a clearer sentence for this, which the screen does not show (`messages/en.json:755`). |
| D2 | Medium | `documents-to-check`, `document-queue.tsx:201` | "File it" is the blue button and "Open" is the quiet one, though the reader must look first; the paper opens in another tab and is out of sight while filing. |
| D3 | Medium | `app/(bos)/projects/documents/page.tsx:29` | With "All companies" chosen, the queue shows the first company and never says that another has papers waiting; the choice is not in the address, so it is lost on a reload. A company chosen in the top bar is followed correctly. |
| D4 | Low | `documents-to-check` | The same thing is a "document" in the title and buttons and a "paper" in the text and the form. |

### Subsidy approvals and maintenance contracts
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| S1 | High | [projects-subsidy-queue-phone.png](pictures/projects-subsidy-queue-phone.png), `app/(bos)/projects/subsidy/page.tsx:91` | On a phone the state and the date of every approval are off the right edge (the table is 523 px in 366), so a person cannot tell what waits for them without finding that it slides. |
| S2 | Medium | [projects-subsidy-queue.png](pictures/projects-subsidy-queue.png) | "Approvals waiting" mixes those not yet sent with those sent and waiting for an answer, and no row says what the reader should do. |
| S3 | Medium | [projects-subsidy-queue.png](pictures/projects-subsidy-queue.png), `subsidy/page.tsx:72` | The ten stage counts look like a summary to press, but the three projects at Survey cannot be reached from their "3". |
| S4 | Low | `subsidy/page.tsx:146` | A long list is cut with a sentence and no way to see the rest. |
| S5 | Medium | `cmc-register`, `messages/en.json:1155` | "CMC register" is an abbreviation in the menu and the title; the page's own text calls them maintenance contracts. |
| S6 | Low | `components/projects/cmc-register.tsx:111` | The register and the subsidy table use a header without the grey band that other tables have. |

### Across the area
| No. | Severity | Where | What a person struggles with |
|---|---|---|---|
| X1 | Medium | `nav.ts:408` to `:453` | Five menu entries serve one subject, three with the same icon, for the Executive, General Manager and Project Manager. Documents to check, Subsidy approvals and CMC register are lists of projects that wait for something. |
| X2 | Medium | The six screens as the Executive | A person with several companies chooses one in four ways on these pages besides the top bar: a filter that needs a press (Projects), a field that acts at once (Visit schedule), a row of buttons (Subsidy, CMC) and a field that is forgotten on reload (Documents). |
| X3 | Medium | Home as the Project Manager, seen | The Project Manager's home is a copy of the menu as cards, so no screen gathers the visits, papers and approvals waiting today; the `home` area covers it. |
| X4 | Low | `projects-screen.tsx`, `cmc-register.tsx`, `queue-panel.tsx`, `handover-panel.tsx` | Tables are built in four ways, tabs in two and empty states in two (a framed box or a plain line), and the end of a list is "Load more" or "Show more". |
| X5 | Low | `components/screens/screen.tsx:7`, seen on Projects | While loading, every page shows the same six-row list, the board and the project page too, so the page jumps when it arrives. |

### Accessibility
- **Good:** every drag has another way (a visit's Move form, by keyboard and on a phone); tables have captions; the open tab is announced. On the project page the Tab key followed the reading order.
- **Target size:** the schedule's "Previous", "Today" and "Next" are 20 px high (22 px on a phone), and the people and crew boxes are 16 px in 20 px rows (`project-actions.tsx:335`, `components/schedule/crews-panel.tsx:195`). They rely on the spacing exception of WCAG 2.2 and miss the design system's 44 px on phones. **Medium** (X6).
- **Colour alone:** a clash on the desktop board (V5) and a loss in Costs (T8).
- **Landmarks:** the not-found page puts a second `main` inside the first. **Low** (X7).

## 4. Actions
"PM" is the Project Manager, "GM" the General Manager, "Engineer" the Field Engineer. Roles are the seeded grants of `packages/db/seeds/role-permissions.ts`; an Executive can change them. Main, plain, quiet and red are the design system's primary, secondary, ghost and danger buttons.

| Screen | Action | Where it sits, and its look | Roles |
|---|---|---|---|
| Projects | Show projects; Clear filters | Under the filters; main, plain | Executive, GM, PM, Accounts, Lead Converter, Engineer |
| | Open a project | The number, a link | The same |
| | Load more | Under the table; plain | The same |
| Project page | All projects | Heading row; plain | The same |
| | Change people | Heading row; plain | Executive, GM, PM |
| | Put on hold; Resume; Cancel project (not for Surya Ghar) | Heading row; plain | Executive, GM, PM |
| | Complete project (once every step is done; not for Surya Ghar) | Heading row; main | Executive, GM, PM |
| | Book a visit | A sentence above the tabs; link | Executive, GM, PM |
| | Open the customer | Under the heading; link | Executive, GM, PM, Accounts; not the Engineer |
| Steps | Mark done | On the next step's row; main, small | Executive, GM, PM; Engineer on their own projects |
| | Open signature | In the handover step's row | Who reads the project |
| Survey | Open photo | One button per photo; plain | Who reads the project; at own scope, the photos they took |
| Documents | Ask on WhatsApp | On each step | Executive, GM, PM; Engineer on their own |
| | Check documents (when papers wait) | In a sentence at the top; link | The same |
| Subsidy | Start subsidy steps | In place of the tab's content; main | Executive, GM, PM |
| | The stage's next move (Survey done, Start load increase, Load increase sanctioned, Agreement signed, Material delivered, Installation done, Sign off quality check, Subsidy received) | In the current stage's card; main | Executive, GM, PM |
| | Cancel subsidy steps | At the right of the same card; plain | Executive, GM, PM |
| | Send for approval; Send again | In the approval's card; main | Who writes the project |
| | Record approval | In the approval's card; main | Executive, GM, PM, never the sender |
| | Record return | In the approval's card; plain | Executive, GM, PM |
| | Prepare the pack; Prepare again; Open the pack | Lower in the approval's card | Who writes the project; opening needs the customer's record |
| | Save details | At the foot of the details form; main | Who writes the project |
| Quality checks | Fill the checklist; Submit for sign-off | On the check; form's foot, main | Who writes the project |
| | Sign off; Send back | On the waiting check; main, plain | Executive, GM, PM, not on their own check |
| | Open photo | In the answers; plain | Who reads the project |
| Costs | Open the job sheet | Under the figures; link | Executive, Accounts |
| | Add a charge | Right of the charges' text; main, small | Executive, Accounts |
| | Reverse | On each charge's row; plain, asks first | Executive, Accounts |
| Handover | Open the kit | Twice; main, small | Executive, GM, PM, Accounts |
| | Prepare the kit again | Beside it; plain, small | Executive, GM, PM |
| | Renew | Under the contract; main, small | Executive, GM, PM |
| Schedule: Board | Previous, Today, Next | Left, above the board; links | Executive, GM, PM |
| | Day or Week; Engineers or Crews; Show map (off by default) | Beside them; joined buttons | The same |
| | Open a visit; drag a visit | On the board | The same |
| | Confirm visit; Move; Record as done; Cancel visit | Foot of the visit's details; main, then plain | The same |
| Schedule: Waiting | Book a visit | Each row's end; plain | The same |
| | Suggest free times; Propose visit; Book visit | In the form; plain, plain, main | The same |
| Schedule: Time away | Record time away; Remove | Above the list, main; each row, plain, no question | The same |
| Schedule: Crews | New crew; Edit; Archive | Above the list, main; each crew | The same |
| Documents to check | Open; File it; Reject | Foot of each card; plain, main, plain | Executive, GM, PM; Engineer on their own |
| | Show more | Under the list | The same |
| Subsidy approvals | Open a project | The number, a link | Executive, GM, PM |
| CMC register | Due for renewal, Running, Ended, Renewed | Above the list; buttons | Executive, GM, PM, Accounts |
| | Renew | Each row's end; plain | Executive, GM, PM |

**Related actions kept elsewhere:** the steps, quality checklists and required papers these screens follow are changed under Settings, and nothing here leads there (the `settings` area covers those screens).

## 5. What each role comes to do
The order is a judgement from the evidence named; nobody's use was measured. The area's own menu entries per role are in brackets.

| Role | Most frequent first | Evidence |
|---|---|---|
| Project Manager (5) | 1. See what waits today: late steps, papers, approvals. 2. Book and move visits. 3. Move a project's steps and subsidy stages on. 4. Check papers. 5. Sign off quality checks. 6. Name the people. 7. Renew contracts (rare) | PRD §2 "Projects, subsidy gates, scheduling, QC"; PRJ-01 to PRJ-04; `projects.write`, `projects.gate.approve`, `projects.qc.signoff` and `projects.schedule.write` for the company; the late-step notice goes to the project's owner. The order of 2 and 3 is a guess |
| General Manager (5) | 1. See what is late or stuck. 2. Record approvals and returns. 3. Sign off quality checks. 4. Decide holds and cancellations. 5. Follow contracts due | PRD §2 "Operations, SLAs, escalations; no cost data"; PRJ-02, PRJ-07 (the yearly reminder is theirs). That a GM seldom books visits is a guess |
| Executive (5) | 1. See how many projects stand where, across companies. 2. Look at one project's margin. 3. Decide an exception | PRD's measure "Project cycle time from survey to handover"; `finance.cost.read`; all four companies. The order is a guess |
| Accounts (2) | 1. Add labour and contractor charges. 2. Read a job's cost. 3. Check whether a contract was renewed | PRJ-05, FIN-05; `finance.cost.write`; only `projects.read` here. They reach Costs by finding a project first (L1) |
| Field Engineer (2) | 1. See the day's jobs. 2. Fill the survey and quality check, mark a step done. 3. Get missing papers | PRD §2 and FLD-01: this work is in the Android app; here they hold `projects.read` and `projects.write` for their own projects. That these web pages are their second choice is a guess |
| Lead Converter (1) | 1. Answer a customer's "where is my project?" | `projects.read` for their own; CRM work in PRD §2. A guess |
| Other roles (0) | Nothing here | No `projects.read` |

**What this says about the menu:** for the three managing roles the first job is "what waits today", and it is spread over four entries and the project pages. The Visit schedule is a tool of its own. The other three entries are views of waiting projects (X1).

## 6. What I did not see
- **Error states.** Only refusals inside forms (D1, A7) and the not-found page were seen. A page whose data fails to load was read in the code (`FailureMessage`) and not seen.
- **Loading** was seen on Projects only; every page here uses the same one (X5).
- **Empty states seen:** Projects, Documents to check, Time away, Crews, the crews' board, and Steps, Costs and Survey. **Not seen:** Subsidy approvals, CMC register, Waiting for a visit.
- **The map** of the day's visits is behind a switch that is off by default.
- **A crew's row and its editing,** and the board with several visits in one cell or 30 engineers: the seeded records have none.
- **A subsidy project past Feasibility,** one completed, and one before its subsidy steps start: read in the code.
- **A screen reader, 200 % zoom and an enlarged font** were not tried, and I did not test whether a fixed bar can hide the focused control.
- **A real phone:** the phone pictures are Chromium at 400 px, so touch dragging and the keyboard over a form were not tried.
- **Other areas' pictures,** left to them: the customer page's projects and papers, starting a project from an order, the settings screens, the reports, the field app and the job cost screens.

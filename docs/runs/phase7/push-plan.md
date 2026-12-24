# The push from 23-12-2026: slices, order and the follow-ups sorted

The lead's working plan for the push ([DECISIONS](../../11-decisions.md), 23-12-2026). The state of each item is [STATUS](../../10-status.md)'s; this page says what each slice holds, who takes it and what waits on whom. The seats' lanes are on `ops/seats`.

**Contents:** [1. The slices](#1-the-slices) · [2. The order of the merges](#2-the-order-of-the-merges) · [3. The follow-ups, sorted](#3-the-follow-ups-sorted) · [4. Questions for the owner](#4-questions-for-the-owner) · [5. What the client owes](#5-what-the-client-owes)

## 1. The slices
Each `fu-*` slice's brief is `docs/runs/phase7/<slice>.md` on its branch `fix/<slice>` until it merges.

| Step | Slice | Tier | Holds | First seat |
|---|---|---|---|---|
| 1 | SR1 sessions and lockout, `feat/sr1-sessions-lockout` | A | built; two reviews at once | 1 and 6 |
| 2 | [`fu-merge-guard`](fu-merge-guard.md) | A | the owner's label judged by the merge workflow; the workflow's gaps | 5 |
| 2 | `fu-finance-speed` | A | ageing and job costs under 300 ms; one lock order at 00:30 | 10 |
| 2 | `fu-messaging-controls` | B | a Low rating holds marketing, click-to-dial off, a number brought back, template form, voice notes and video | 14 |
| 2 | `fu-voice-fallbacks` | B | a text box when voice is down, the right fault named, voice spend and its stop, failed transcriptions | 15 |
| 2 | `fu-hr-leave` | B | leave asked for someone, approved leave on the schedule | 19 |
| 2 | `fu-files-guides` | B | retired bytes deleted, OCR files packed, guides reused | 20 |
| 2 | `fu-sales-assistants` | B | a quote's sent time, look-alike letters, step names, the converting call bar | 1, after its review |
| 2 | `fu-ci-journeys` | B | CI's journeys: limit, a real webhook, unique phones, flakes, masks, the load harness, Dependabot | 6, after its review |
| 2 | `fu-test-suites` | B | the suites: refusals that prove a refusal, aged databases, midnight, timing | 5, beside its first |
| 2 | `fu-dev-scripts` | C | the integration, drill, watcher, renumbering and load scripts, and the client's progress page | 10, beside its first |
| 2 | `fu-phone-signout` | A | signing out from the phone's code screen ends its record; briefed once SR1 merges, since it changes the same files | to be given |
| 3 | [The visual audit](ux-audit.md), twelve areas | C | every page in light, dark and phone | 2, 3, 4, 7, 8, 9, 11, 12, 13, 16, 17, 18; done 23-12-2026 |
| 3 | `fu-field-jobs` | B | from the audit: one job's work never saved under another; the camera's picture; claims kept | 18 |
| 3 | `fu-sales-truth` | B | from the audit: lists that hide rows, held orders, the wrong main button | 7 |
| 3 | `fu-stock-truth` | B | from the audit: dispatches out of sight, questions before stock or money moves | 8 |
| 3 | `fu-imports-truth` | B | from the audit: each kind's words, true counts, vendors added twice | 9 |
| 3 | `fu-projects-truth` | B | from the audit: visits for PM Surya Ghar projects, safe endings, filing a paper | 11 |
| 3 | `fu-money-confirm` | B | from the audit: questions before a payment is undone; a sent claim opens | 12 |
| 3 | `fu-settings-safety` | B | from the audit: what is saved is what is seen; keys and connectors ask first | 13 |
| 3 | `fu-shell-search` | B | from the audit: customers found; a part of the shell fails alone; changing company | 2 |
| 3 | `fu-inbox-knowledge` | B | from the audit: only what a person may decide; a knowledge file opens | 16 |
| 3 | `fu-papers` | B | from the audit: company contacts, labels that fit, package labels, emails | 17 |
| 3 | `fu-page-weight` | B | from the audit: room in every page's weight for the visual build; needs `checks-ok` | 4 |
| 3 | The design proposal | C | written from the audit; **the owner approves it before any build** | to be given |
| 3 | The build: the menu and shared layouts, then the dashboard, then each area | B | the 10/10 checklist | after the approval |
| 4 | CL1 The client's answers | A | whenever they arrive | |
| 5 | The production-only slice, then G7 | B | after every other slice, CL1 included | |
| 6 | Production | | [DEPLOY](../../runbooks/deploy.md), each step on the owner's go-ahead | |

## 2. The order of the merges
1. The push's documents (this page).
2. **fu-merge-guard**, so that no later change to the checks can merge unread, and SR1 sessions and lockout; whichever is ready first, since they share no file.
3. **fu-ci-journeys**, whose longer limit and steadier journeys help every merge after it.
4. **fu-finance-speed**, the largest change to the database's rules.
5. fu-test-suites, fu-messaging-controls, fu-hr-leave, fu-voice-fallbacks, fu-sales-assistants, fu-files-guides and fu-dev-scripts, as each is ready; each renumbers its migrations after `main`'s last.
6. fu-phone-signout, after SR1.
7. The audit's slices, faults of behaviour that wait for no design: fu-field-jobs after SR1, fu-projects-truth after fu-hr-leave, fu-papers after fu-files-guides, fu-inbox-knowledge after fu-voice-fallbacks, the others as each is ready; fu-page-weight after fu-shell-search and before the visual build.
8. The visual slices: the menu and shared layouts first, alone; then the dashboard; then the areas.

**Hot files,** one slice at a time: `ci.yml` and the journeys' support files (fu-ci-journeys), `automerge.yml` (fu-merge-guard), `app.platform_only_permissions()` (fu-hr-leave first), `integration-health.ts` (fu-voice-fallbacks). Screens the visual build will redraw get no layout work before it.

## 3. The follow-ups, sorted
STATUS's 96 rows of 22-12-2026, each checked against the code on `main` `59924ec2a`.

### Built now
The slices of step 2 above. The visual build takes three more: the Companies table's five buttons, the home cards' full stops, and the page budgets with the shell's share of them.

### Already done, or closed
| Follow-up | Why |
|---|---|
| `MOBILE_JWT_*` required at start | in `productionConfigProblems()` since F5 (`apps/web/src/auth/deps.ts`) |
| TC2's cap counted before the signature | counted after it since G5 (`apps/web/src/integrations/tally/routes.ts`) |
| `app.file_is_sensitive()` with no company filter | filtered since G4 (`0402_g4_sweep_fixes.sql`) |
| `@sentry/react-native` and `expo-file-system` in the field app | both installed and used |
| DP1 review R3 | the export audits each part's rows |
| The build gate `vercel-ignore.ts` | gone with the previous stack |
| The converting seed's phone numbers; the outbox suites on an aged database; the flakes of `click-to-dial.spec.ts` and `procurement.spec.ts:33` | fixed by #336, #327, #330 and two changes of 04-12-2026 |
| SR1 review item 9, SR1-M1 and SR1-M3 | built on `feat/sr1-sessions-lockout` |
| The `is_agent_request()` prefix (A3 review L6) | not built: it saves one cheap check and changes many rules; the lead's call |
| `merge-union.py`, the 30-minute journey run, a finding on one branch failing every scan, Dependabot's old base, lint in seven parts, the Fable bar, the button rule's reach | knowledge, not work: kept in [slice-integration §10](../../runbooks/slice-integration.md#10-lessons) and the runbooks |

### Needs production (step 6)
A changed secret and the restart (ND4's M2) · the trial's checks · hosted OCR and its timing · the first database copy and the restore drill · source maps against the budget · the proof page's render, Account 360, imports and ⌘K measured there · QStash's batch of 200 · the screen-pop's 2 seconds over Realtime · the two indexes that hold writes while they build · voice latency from Mumbai · consent routing on the Exotel sandbox, calls missed during an Exotel outage and its recording host (all three with the live Exotel account) · Sarvam AI's real answers and prices · the load test, with `createQuote`'s time (its save is 40 to 130 ms; the rest is the PDF made inside the request locally).

### Waits on the owner or the client
§4 and §5 below.

### Waits on others' releases
TypeScript 7, ESLint 10, `@types/node` 26, Babel 8's decorators (Expo is on Babel 7), React Native 0.89 (Expo names it first), Tailwind 4 in the field app, and the accepted advisories of `pnpm-workspace.yaml`. The weekly audit watches them.

### Held for `ANTHROPIC_API_KEY`
One branch, `hold`: the AI change of 11-12-2026, `setup-node` in `agent-evals.yml` (#402), and any later change to an assistant's files.

## 4. Questions for the owner
| # | Question | Blocks |
|---|---|---|
| 1 | Approved leave: who may cancel it (the person, their approver, HR), and until when (before it starts, or also after)? Do the days go back to the balance? | the second half of HR1's finding 7 |
| 2 | Files holding costs, margins or supplier rates in Knowledge: should the filing form ask, and file a "yes" for Executives only? | Ask never quoting a cost to a General Manager |
| 3 | A customer's document that was uploaded and never filed: after how many days is it deleted? | J3's finding 5 |
| 4 | Talk to Shakti: is there a spending limit per day for the whole group, beside the limit per person? How much? | the group limit; the stop switch is built without it |
| 5 | An anonymised customer's WhatsApp files: removed at once, as call recordings are, or kept three years? | the retention switch |
| 6 | The Radix update: take it, with about 3 kB more on the signed-in pages? The visual build touches those menus and dialogs anyway | Dependabot's #438 |

## 5. What the client owes
CL1 and go-live wait on these; the message to send is the one of 20-12-2026.
- **The 13 questions** of [checklist answers §3](../../13-client-packs/checklist-answers.md#3-questions-back-to-the-group).
- **Prices and tax:** the price list per customer type, the kit prices, the remaining HSN codes and rates, five to ten past invoices, and the CA's confirmation of rounding and the 70:30 split.
- **Engineering:** the pump and rooftop sizing values, and the solar pump chart.
- **Documents:** each company's letterhead, logo (also for dark backgrounds), bank account and UPI ID.
- **Sales:** each dealer's credit limit and days; the export of today's CRM and the sheets in use.
- **Legal:** the privacy notice, consent wording, recording notice, and the retention periods (FIN-2, FIN-3, voice sessions, spoken commands).
- **People:** the testers per role, the staff list, leave and attendance rules, holidays; who records customer loans.
- **Slow to open:** the DLT registration, Meta's business verification with a WhatsApp number per company, the Tally visit.

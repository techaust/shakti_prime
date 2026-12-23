# Screen audit, December 2026: settings and admin

One of the audits behind the design proposal ([the brief](../../runs/phase7/ux-audit.md)). It covers every `/settings` and `/admin` screen: 12 settings and 22 admin addresses, 34 in all. It records what is there and what a person struggles with; it proposes nothing to build.

**Contents:** [Summary](#1-summary) · [Screens and scores](#2-screens-and-scores) · [Findings](#3-findings) · [Actions](#4-actions) · [What each role comes to do](#5-what-each-role-comes-to-do) · [What was not seen](#6-what-was-not-seen) · [Pictures opened](#7-pictures-opened)

## 1. Summary

The worst five, in order:

1. **On a phone nobody can rename a project step or a checklist item:** three buttons beside the name leave a box a few pixels wide (S1).
2. **Two settings save something other than what the person sees:** adding a document that a step already asks for replaces the old entry without a word (S2), and a company's list that fails to load leaves the last company's list on screen, ready to save under the new name (S3).
3. **Every company action looks the same:** Companies shows 20 identical buttons in ragged rows, and across the area the main button sits in eight different places (S4, S5).
4. **Settings are 17 entries at the bottom of a 74-entry menu:** the entry of the screen that is open is three screens below the visible part, so the menu never shows where the person is (S6).
5. **Strong actions fire on one press:** stopping every agent, turning off a Tally connector or a website key, and disconnecting a lead form ask nothing first (S7), while two Save buttons do nothing and say nothing (S8).

## 2. Screens and scores

How to read the table. **Kind**: the layout kind and its width. **Weight**: the JavaScript limit in `apps/web/js-budget.json`, then the last measured size, in kB. **Pictures**: *repo* means light, dark and phone exist in `apps/web/e2e/__screenshots__` ([section 7](#7-pictures-opened)); *part* means only a dialog or one region is pictured there; *own* means this audit took the full page in light, dark and at 400 px. This audit took every screen below in all three modes on the seeded database; [section 6](#6-what-was-not-seen) says which of those were only measured. **Menu**: every screen marked *Admin* has its own entry in the side menu's Admin group.

All screens use the shared page frame and the colour tokens; no hard-coded colour was seen, and light and dark hold the same content everywhere. Each page has one main heading and no skipped heading level. No screen scrolls sideways at 400 px.

| Screen | Kind | Menu | Weight | Pictures | Score | The one change that would raise it most |
|---|---|---|---|---|---|---|
| Companies `/settings/companies` | List, wide | Admin; needed | 235, 234.4 | repo; dialogs own | 4 | One clear main action per company, and a sign of what is still missing (S4, S20) |
| Pipelines `/settings/pipelines` | Settings, wide | Admin; needed | 210, 209.0 | repo | 3 | Split the five subjects on this 5,802 px page (S9) |
| Lead sources `/settings/lead-sources` | Settings, wide | Admin; could sit beside Integration health | 210, 209.1 | repo; dialog own | 5 | Ask before Disconnect and Turn off (S7) |
| Tax rates `/settings/tax` | List, full | Admin; needed for Accounts | 235, 234.4 | repo; dialogs own | 5 | A way for one company's Accounts person to change a rate (S10) |
| WhatsApp templates `/settings/whatsapp-templates` | Settings, wide | Admin; needed | 207, 206.0 | repo | 4 | Show one company at a time (S11) |
| Document requirements `/settings/document-requirements` | Settings, wide | Admin; one of four about projects | 219, 217.6 | repo; dialog own | 3 | Never replace an entry from Add (S2) |
| Project steps `/settings/project-steps` | Settings, wide | Admin; one of four about projects | 208, 207.1 | repo; editor own | 3 | Give the name its own line on a phone (S1) |
| Quality checklists `/settings/checklists` | Settings, wide | Admin; one of four about projects | 209, 207.8 | repo; editor own | 3 | The same (S1) |
| Payment terms `/settings/payment-terms` | Settings, wide | Admin; one of four about projects | 208, 207.2 | repo; dialog own | 6 | Open at the company chosen at the top (S12) |
| Lenders `/settings/lenders` | List, wide | Admin; used rarely | 202, 200.7 | part; own | 5 | Put Add lender where other lists have it (S5) |
| Your profile `/settings/profile` | Settings, form | Profile menu; right | 206, 203.8 | repo | 7 | Bring the four mobile number rows into one form (S23) |
| Notification settings `/settings/notifications` | Settings, form | Profile menu and notices; right | 202, 201.5 | repo | 4 | Show only the notices the person's role can get, in groups (S13) |
| Team members `/admin/users` | List, full | Admin; needed | 252, 250.8 | repo; dialogs and menu own | 6 | Put Invite in the page's header and keep emails whole (S5, S22) |
| Roles `/admin/roles` | List, full | Admin; could be reached from Team members | 235, 233.8 | repo | 6 | Say what sets each role apart instead of a count (S22) |
| One role `/admin/roles/[roleKey]` | Form, wide | From Roles; right | 207, 206.1 | own | 4 | Show the changed and given permissions first, and find one by typing (S14) |
| Activity log `/admin/activity` | List, full | Admin; needed | 252, 250.9 | repo; details own | 7 | Shorter cards on a phone, where 50 rows take 12,140 px (S21) |
| Integration health `/admin/integrations` | Dashboard, full | Admin; needed | 258, 257.3 | repo | 4 | Start with one line: is anything wrong, and what should be done (S15) |
| Tally connector `/admin/integrations/tally` | Settings, wide | Admin; could sit inside Integration health | 205, 204.0 | part; own | 4 | Ask before Turn off, and move publishing a version away from daily use (S7, S16) |
| Agents `/admin/agents` | Settings, full | Admin; needed | 247, 246.4 | repo | 4 | Say plainly what each agent is allowed to do now (S17) |
| Triage proposals `/admin/agents/shadow` | Report, full | From Agents; right | 243, 242.3 | repo with proposals; own | 5 | Same layout and address as the newer two reports (S18) |
| Co-pilot report `/admin/agents/copilot` | Report, full | From Agents; right | 245, 243.7 | part; own | 4 | Figures as a table, without the lines of zeros (S18) |
| WhatsApp drafts `/admin/agents/concierge` | Report, full | From Agents; right | 244, 243.5 | part; own | 4 | The same (S18) |
| Sizing report `/admin/agents/sizing` | Report, full | From Agents; right | 210, 199.2 | part; own | 5 | Make the way to the suggestions look like a link (S19) |
| Orchestrator report `/admin/agents/orchestrator` | Report, full | From Agents; right | 210, 199.2 | part; own | 5 | The same (S19) |
| Co-pilot's suggestions to review `…/copilot/sample` | Print sheet, full | From the report; right | 199, 198.3 | part; own | 6 | Go back to the same company and dates (S18) |
| WhatsApp assistant's `…/concierge/sample` | Print sheet, full | From the report; right | 199, 198.3 | part; own | 6 | The same (S18) |
| Sizing agent's `…/sizing/sample` | Print sheet, full | From the report; right | 206, 195.3 | part; own | 6 | The same (S18) |
| Orchestrator's `…/orchestrator/sample` | Print sheet, full | From the report; right | 206, 195.3 | part; own | 6 | Customer and project names that look like links (S19) |
| Agent runs `/admin/agents/runs` | List, full | From Agents; right | 205, 195.1 | part; own | 4 | Let the person choose the company (S12) |
| One run `/admin/agents/runs/[id]` | Detail, full | From the runs; right | 205, 195.1 | part; own | 4 | Say in one sentence why it ended as it did, above the raw text (S17) |
| Privacy `/admin/privacy` | List, full | Admin; needed | 255, 254.5 | own | 6 | Show what is due in every company at once (S12) |
| One privacy case `/admin/privacy/[id]` | Detail, wide | From Privacy; right | 222, 221.0 | part; own | 6 | One main action at a time (S5) |
| Privacy incidents `/admin/privacy/incidents` and one incident | List, full; detail, wide | From Privacy; right | 237, 235.8 both | own | 5 | Name the two main buttons as things to do, and make the deadline stand out (S24) |

Weight: every screen is inside its limit, most by 1 to 2 kB, so even a small shared addition breaks several limits at once.

## 3. Findings

Severity: **high**, a person cannot do the task or does the wrong thing; **medium**, slow, confusing or inconsistent; **low**, finish. Paths are under `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Repo pictures are named `<spec>/<picture>`.

### High

**S1. The name box of a step or a checklist item is unusable on a phone.** High. [Project steps](pictures/settings-steps-editor-phone.png), [checklists](pictures/settings-checklist-editor-phone.png); `components/projects/steps-screen.tsx:216`, `components/projects/checklists-screen.tsx:250`. Move up, Move down and Remove share the line with the box at 400 px, which leaves one visible letter in Project steps and puts Move up on top of the box in Quality checklists, so a person cannot read or type a name.

**S2. "Add a requirement" silently replaces one that is already there.** High. [Picture](pictures/settings-requirement-overwritten.png); `components/documents/requirements-screen.tsx:254`, `packages/domain/src/commands/documents/documents.ts` (`documents.requirement.set`). The list offers every document, also those the step already asks for. Tried on the seeded company: adding Electricity bill to Survey with only Bank proof ticked changed the existing Electricity bill to take a bank proof, its old choice was lost, and the notice said "Requirement saved."

**S3. A company's list that fails to load leaves the last company's list under the new name.** High, though only when the read fails. `components/pipelines/outcomes-editor.tsx:41`, `components/pipelines/score-rules-editor.tsx:53`, `components/documents/requirements-screen.tsx:79`, `components/loans/lenders-screen.tsx:67`. Tried by stopping the read: the company box showed the new company, the old rows stayed, a sentence said that something went wrong, and Save outcomes and Edit stayed on, so a person on a weak connection can save one company's call outcomes over another's. Lenders and Document requirements also show no sign that they are loading.

**S10. Accounts of one company is told to do something it cannot do.** High for that person. Repo `catalogue/tax-rates-one-company`; `components/tax/tax-settings-screen.tsx:110`. PRD SAL-02 gives tax rates to Accounts, working in the All companies view. A person with Accounts in one company sees "choose All companies at the top of the screen first", but has no company switcher and no Add button, and nothing says whom to ask. A General Manager of one company reads the same advice on Agents (`agents.admin.levelCompany`).

### The buttons and the menu

**S4. Companies shows 20 buttons that all look alike.** Medium. Repo `admin/companies`; `components/companies/companies-screen.tsx:110` to `:153`. Each of the four companies has Edit, Logo and letterhead, Bank account, Print a proof page and Numbers, all secondary, wrapped over three uneven lines that touch the row's borders at 1280 px, so the eye finds no order and no main action. "Numbers" does not say phone numbers, and "Bank account" is both a column and a button. On a phone each company's card holds five stacked buttons at the right edge and the page is 2,232 px tall.

**S5. The main button is in a different place on almost every screen.** Medium. Seen in eight places: in the page's header (one case, one incident), at the right of a line of its own under the page's header (Team members), at the right of a section heading (Tax rates, Payment terms, Lead sources), under the company box at the left (Lenders), at the right of a row of view buttons (Privacy, Document requirements), beside the last box of a form (Activity log, reports, Tally connector), at the bottom left of a card or page (Notification settings, a Tally version, commission rules) and at the bottom right (call outcomes, score rules, one role). The page frame has a place for actions in its header (`components/shell/page.tsx:39`), but only details, Agents and the reports use it, mostly for the way back. Several screens show more than one main button: Tally connector five, one incident two, a privacy case two once a copy is asked for (repo `privacy/privacy-case-copy-ready`). In Document requirements the chosen view, "Standard installation", looks exactly like the main button beside it.

**S6. The settings are 17 menu entries that nobody can see.** Medium. `nav.ts:617` to `:829`. An Executive's menu has 74 entries, 21 of them in the Admin group (17 here and four of HR). On `/settings/lenders` the marked entry sits 2,504 px down in an 800 px window and the menu does not scroll to it, so it never shows which screen is open; a keyboard user passes 83 stops before the first button of Companies unless they use the skip link, which is there and works. Four entries are about how projects and orders run (document requirements, project steps, quality checklists, payment terms), and Roles, Lenders, Tally connector and Lead sources are opened rarely (a guess).

**S7. Strong actions run on one press, with no question.** Medium. Stop all agents (`components/agents/agents-screen.tsx:253`), Turn off, Turn old key off and Unlink on a Tally connector (`components/tally/tally-connectors-screen.tsx:292`, `:277`, `:338`), Turn off a website key and Disconnect a form (`components/lead-sources/lead-sources-screen.tsx:363`, `:221`), Take out of use a calling number (`components/companies/channels-dialog.tsx:170`). A turned-off connector or key cannot be turned on again, so a slip means a new key typed on the office computer or into the website. These buttons are also the faintest on the screen, with no danger colour, except Stop all agents. Suspending a person and archiving a stage do ask first.

**S8. Two kinds of Save do nothing and say nothing.** Medium. `components/whatsapp-templates/templates-screen.tsx:177` and `components/pipelines/pipeline-card.tsx:89`. Pressing Save on a WhatsApp update with no template chosen, or Save pipeline with nothing changed, sends nothing and shows neither a message nor an error, so a person cannot tell whether it worked. Tried on both. In the first case a person who only cleared the tick "Send this update to customers" believes it was switched off.

### The screens

**S9. Pipelines is five settings on one page.** Medium. Repo `pipelines/settings-pipelines`. Pipelines and stages, call outcomes, lead scores, referral partners and commission rules make a page of 5,802 px on a desktop and 10,312 px on a phone, with 132 controls and no list of its parts. Moving, adding or archiving a stage saves at once, the pipeline's name and times wait for Save pipeline, and the outcomes wait for another Save further down. Choosing another company in call outcomes or lead scores throws away unsaved edits without a warning (tried). The stage buttons shift sideways where one row has Archive and the next has not.

**S11. WhatsApp templates lists every company at once.** Medium. Repo `whatsapp-quotes/whatsapp-templates`. Four companies of eight updates give 32 Save buttons over 5,755 px (7,163 px on a phone). Save sits beside the template box, but it also saves the tick under it. Where no template fits, "Send this update to customers" stays ticked although nothing is sent. The registered templates show their internal names (`order_confirmed_note`), and their plain table is squeezed at 400 px where other tables become cards.

**S12. The company is chosen in five ways, and the choice at the top is often ignored.** Medium. By the switcher at the top (Team members, Activity log, Integration health, Agents), by a box on the page (Lead sources, Payment terms, Lenders, Document requirements, Project steps, Quality checklists, the reports), by buttons in a row (Privacy, Incidents), by every company in turn (WhatsApp templates), or not at all. Agent runs says "All companies" at the top, shows Shakti Supreme alone and offers no way to change it on the page ([picture](pictures/settings-agent-runs-one-company.png), `app/(bos)/admin/agents/runs/page.tsx:38`). Lead sources, Payment terms, Lenders and Document requirements always open at the first company, whatever is chosen at the top (`components/lead-sources/lead-sources-screen.tsx:54`, `const first = companies[0]?.id` in the other three pages). Document requirements has two company boxes that do not follow each other. Privacy shows one company's cases and count, so a case falling due in another company stays unseen.

**S13. Notification settings lists 32 kinds of notice to everyone.** Medium. Repo `notifications/notification-settings`; `components/notifications/notification-settings.tsx:80`. A tele-caller sees the same list as an Executive, with stock and purchase notices among them, as 64 ticks in one ungrouped table 3,624 px tall on a phone, with the only Save at its end. Each tick is 16 px with no larger area to press, against the 44 px of `docs/08-design-system.md`. The quiet hours box follows the browser and showed "10:00 PM" where the text asks for the 24-hour clock.

**S14. One role's permissions are more than 80 equal boxes, and the keyboard's place is hidden.** Medium. [Picture](pictures/settings-role-focus-hidden.png); `components/roles/role-editor.tsx:75`. The page is 5,977 px tall (9,879 px on a phone) with no search, no way to show only what the role has, and "Not given" as strong as "All companies". While tabbing down at 1280 px, 19 of the 90 stops were wholly behind the bar that stays at the bottom, and 30 were covered wholly or in part on a phone, so a keyboard user types into a box they cannot see (WCAG 2.2, 2.4.11 Focus Not Obscured). Leaving with unsaved changes asks nothing (tried). The save dialog is good: it says what changes and how many people are signed out.

**S15. Integration health speaks to the people who built it.** Medium. Repo `integrations/integration-health`. Ten sections over 3,575 px (11,370 px on a phone) and no line that says whether all is well. "Person reactivated", "Held back", "The step that handles it failed" and "Last sending round" do not tell an Executive what broke or for whom, and Send again asks for a cause to be fixed that is not named. "Leads nobody has yet", which is work for the sales team and costs sales while it waits, is near the bottom of a screen only an Executive opens. In the repo's desktop pictures a "What went wrong" badge runs into the next column.

**S16. Tally connector mixes daily care with publishing software.** Medium. Repo `tally/tally-connector-card`, `tally/tally-connector-key` and `tally-releases/tally-release-form`. The form for a new version asks an Executive for a "Check code" and a "Signature", "the long code ending in two equals signs". The new key is shown once with "I have copied the key" but no button that copies it (`components/tally/tally-connectors-screen.tsx:179`; the same in Lead sources, `:295`), and the message also goes when the page is reloaded. Every connector's card keeps an open form to link another Tally company, with its own main button.

**S17. Agents needs its own dictionary.** Medium. Repo `agents/admin-agents`, `agent-traces/agent-run-trace`. "Shadow", "Autonomy", "No setting: Shadow" and "Applies now: Shadow, as no setting is made" stand without an explanation. A green "Running" sits beside "No limit set, so the agent makes no calls". Choosing an autonomy saves at once while the limit beside it waits for Save limit, whose box shows no rupee sign. The same things have several names: agent, assistant and Co-pilot; WhatsApp Concierge and WhatsApp assistant; proposal, draft and suggestion. On a phone the autonomy box and Save limit run out of their card to the screen's edge (`components/agents/agents-screen.tsx:150`, `:489`). One run shows the raw text sent to the AI, with `<untrusted_data source="customer_name">` and answers in code form, under a page meant to say "why it did what it did" (`components/agents/agent-run-trace.tsx:58`).

**S18. The five reports are two families that behave differently.** Medium. Triage, Co-pilot and WhatsApp drafts keep the company and dates inside the page: an address that carries them is ignored (tried), so the view cannot be shared, and "Back to the report" from the suggestions returns to the first company and the last 30 days (`components/agents/shadow-review-page.tsx:72`). Sizing and Orchestrator read them from the address, but lose them on the same way back. "Suggestions by kind" is sentences of figures, mostly zeros ("0 agreed, 0 approved after an edit, 0 differed, 9 not known yet"), so an Executive cannot see at a glance whether an agent is good enough. Repo `shadow-pack/concierge-kinds`, `phase6-reports/orchestrator-report-kinds`.

**S19. Links that look like plain text.** Medium. `components/agents/agent-shadow-report-page.tsx:137`, `components/agents/agent-runs.tsx:46`. "Suggestions to review" in two reports, "Read" in Agent runs, "Open the project" and every customer's name in the reports have the colour of the words around them and no underline. In Agent runs "Read" beside "Not kept" reads as a state. Their height is 17 px, under the 24 px of WCAG 2.2 (2.5.8), unless their spacing excuses them.

### Smaller points

**S20. Nothing says a company is incomplete.** Medium. Repo `admin/companies`. "Not set" for the GSTIN, address and bank account is plain text like any value, so nobody is told that quotes print without them.

**S21. Long lists on a phone.** Low. 50 rows of the Activity log take 12,140 px and 50 agent runs 12,117 px; Team members takes 14,568 px on the seeded data, with each person's menu as three dots alone in the middle of the card (repo `admin/activity-log`, `admin/team-members`).

**S22. Names and words that do not match.** Low. The business lines are "Farmer Pumps, Residential Rooftop, Commercial EPC" in Pipelines and Lead sources, and "Farmer pumps, Home rooftop solar, Commercial solar projects" elsewhere. "Tele-Caller (Lead Calling)" in Roles is a "Lead Converter" in the menu and in Pipelines. The change button is Edit, Change, Change steps, Edit checklist, Change terms or Change permissions. Turning something off is Turn off, Switch off, Take out of use, Archive, Disconnect, Unlink or Suspend. Emails break in the middle of a word in Team members. "Lift sign-in lock" is offered for every person, locked or not (`screens/user-roles.ts:48`). The Activity log's details show a long reference code and "Event workers" as a person.

**S23. Your profile saves its parts one by one.** Low. Repo `profile/profile`. An Executive has four mobile number boxes with four Save buttons, one per company, and Change password is the widest button on the page although it is used least (a guess).

**S24. An incident's buttons read as facts.** Medium. [Picture](pictures/settings-incident-actions.png); `components/privacy/privacy-incidents-screen.tsx:253`. "Board told" and "People told", both main buttons, can be read as already done, while "Tell by 23-12-2026 10:30", a legal deadline, is plain text with no sign of how near it is. In the test browser the time boxes showed mm/dd/yyyy, where every other date box takes DD-MM-YYYY (`components/privacy/privacy-dialogs.tsx:578`, `:643`).

**S25. Some empty and loading states stop short.** Low. Empty lists on Lead sources, Tax rates, Lenders, Tally connector and Privacy have a sentence but no action, where `docs/08-design-system.md` asks for one. Pipelines, Lead sources, Document requirements, Notification settings and Tally connector have no loading picture for the page (no `loading.tsx`), so a press in the menu seems to do nothing until the server answers.

**S26. The phone header overlaps itself.** Low, the shell's own. On the phone pictures of a person with several companies, the arrow of the company switcher sits under the search icon.

### Checked and sound

- Dialogs take the keyboard's focus when they open and give it back when they close; the forms end with Cancel and one main button.
- Moving steps, stages and items works with buttons, so nothing needs dragging (2.5.7).
- Errors say what happened in plain words, and an unanswered read shows a sentence (S3 is about what stays beside it).
- A screen the person may not open says "We couldn't find this screen" and offers the home screen (tried as General Manager, Accounts and tele-caller); it is not in their menu either.
- What a person may not change is hidden, or said to be the Executive's (Agents for a General Manager).

## 4. Actions

Every action of the area, where it sits and who sees it. **Exec** is the Executive, **GM** the General Manager, **Acc** Accounts, **All** everyone signed in. The permission is in `nav.ts` and `packages/db/seeds/role-permissions.ts`; an Executive can give some of them to other roles in Roles. Look: *main* (filled), *second* (outlined), *quiet* (no border), *danger* (red).

| Screen | Action | Where it sits today | Look | Who |
|---|---|---|---|---|
| Companies | Edit, Logo and letterhead, Bank account, Print a proof page, Numbers | Every row, right, wrapped | second | Exec |
| Companies, Numbers | Add, Change | In the dialog, right of each number | second | Exec |
| Companies, Numbers | Take out of use | Beside Change | quiet | Exec |
| Pipelines | Save pipeline (four) | Bottom right of each pipeline's form | second | Exec |
| Pipelines | Move up, Move down | Every stage, right | quiet | Exec |
| Pipelines | Edit, Archive | Every stage, right; Archive on some | second | Exec |
| Pipelines | Add stage | Beside the new name | second | Exec |
| Pipelines, outcomes and scores | Add outcome, Add rule | Bottom left | second | Exec |
| Pipelines, outcomes and scores | Remove | Right of each row | quiet | Exec |
| Pipelines, outcomes and scores | Save outcomes, Save rules | Bottom right | main | Exec |
| Pipelines, referrals | Add partner; Set code; Show more | Left above the list; each row; under the list | second | Exec |
| Pipelines, referrals | Add commission rule | Bottom left of its form | main | Exec |
| Lead sources | Connect a form | Right of the section's heading | main | Exec |
| Lead sources | Change; Disconnect | Every form, right | second; quiet | Exec |
| Lead sources | Make a key | Beside the key's name | main | Exec |
| Lead sources | I have copied it; Turn off | In the key's box; every key, right | second; quiet | Exec |
| Tax rates | Add rate, Add split | Right of each heading | main | Exec, Acc, only with All companies |
| WhatsApp templates | Save (eight per company), with a tick | Beside each template box | second | Exec |
| Document requirements | Switch off or on "Every document waits" | In its card, after the state | second | Exec |
| Document requirements | Standard installation, PM Surya Ghar (views) | Left, above the steps | main, second | Exec |
| Document requirements | Add a requirement | Right, on the views' line | main | Exec |
| Document requirements | Edit | Every document, right | second | Exec |
| Project steps | Change steps | Under each business line's text, left | second | Exec |
| Project steps, editor | Move up, Move down, Remove | Beside each name | second | Exec |
| Project steps, editor | Add a step, Cancel, Publish steps | Bottom left, in that order | second, second, main | Exec |
| Quality checklists | Edit checklist (one per step) | Right of each step | second | Exec |
| Quality checklists, editor | Move up, Move down, Remove; Add an item, Cancel, Publish checklist | As in Project steps | as there | Exec |
| Payment terms | Change terms | Right of the section's heading | main | Exec |
| Payment terms, dialog | Remove; Add payment; Cancel, Publish version | Under each payment; under the list; bottom | second; second; second, main | Exec |
| Lenders | Add lender | Left, under the company box | main | Exec |
| Lenders | Rename, Switch off or on | Every lender, right | second | Exec |
| Your profile | Theme, higher contrast | First card, saved when chosen | choices | All |
| Your profile | Present for leads | Its card, saved when ticked | tick | Those who work on leads |
| Your profile | Save a mobile number | Beside each number | second | Those who may call from the app |
| Your profile | Change password | Its card, full width | second | All |
| Your profile | Sign out a device or phone | Every other device, right; asks for the password | second | All |
| Notification settings | Set up alerts on this browser | First card | second | All |
| Notification settings | Save settings | Bottom left | main | All |
| Team members | Invite a person | Right, on a line of its own | main | Exec |
| Team members | Views, Columns | Right, next line | second | Exec |
| Team members | Change roles, Sign-ins, Phones, Lift sign-in lock, Move all leads, Reset authenticator app, Reactivate, Suspend | In each row's three-dot menu; only those that apply | menu | Exec |
| Team members, sheets | Sign out one device or phone | In the sheet, at once | second | Exec |
| Roles | Change permissions | Every row, right | second | Exec |
| One role | All roles | Header | second | Exec |
| One role | Undo changes, Save changes | Bar that stays at the bottom, right | second, main | Exec |
| Activity log | Show | Beside the last filter | main | Exec, GM, Acc |
| Activity log | View; Load more | Every row, right; under the list | second | Exec, GM, Acc |
| Integration health | Check delivery speed | Left, before its result | second | Exec |
| Integration health | Send again, Process again | Every row, right | second | Exec |
| Integration health | Check files again | Left, in its section | second | Exec |
| Tally connector | Set up connector | Beside the name | main | Exec |
| Tally connector | Make a new key; Turn old key off; Turn off | Top right of each card | second; second; quiet | Exec |
| Tally connector | Read again from start, Unlink | Every linked company, right | quiet | Exec |
| Tally connector | Link | Beside the Tally company's name, each card | main | Exec |
| Tally connector | Publish version | Bottom left of the page | main | Exec |
| Agents | Triage proposals, Co-pilot report, WhatsApp drafts, Sizing report, Orchestrator report | Header, wrapped under the text | second | Exec, GM |
| Agents | Runs | The same line | second | Exec |
| Agents | Stop all agents, Let all agents run | Left, beside the state | danger, second | Exec, GM |
| Agents | Stop, Let it run | Every agent, right | second | Exec, GM |
| Agents | Autonomy of an agent or an action | In the row or card, saved when chosen | box | Exec |
| Agents | Save limit | Beside the limit | second | Exec |
| Agents | Let it act on its own (sign-off) | In the action's card, once its record meets the rule and one company is chosen | main | Exec |
| The five reports | Back to agents | Header; under the text or at the right, by the title's length | second | Exec, GM |
| The five reports | Show | Beside the last date | main | Exec, GM |
| Co-pilot, WhatsApp drafts | Suggestions to review | Left, after the figures | second | Exec, GM |
| Sizing, Orchestrator | Suggestions to review | Left, under the dates | plain text | Exec, GM |
| Suggestions to review | Print, Back to the report | Header | second | Exec, GM |
| Agent runs, one run | Back; filters by agent and ending; Read; older, newest | Header; rounded buttons; every row; under the list | second; choices; plain text | Exec |
| Privacy | Company; Open, All, Incidents | Rows of buttons at the left | choices | Exec, GM |
| Privacy | Add grievance officer or Change | In its card, left | second | Exec |
| Privacy | Log a case | Right, on the views' line | main | Exec |
| One privacy case | All cases | Header, first | second | Exec, GM |
| One privacy case | Start work, then Mark answered; Refuse | Header | main; second | Exec |
| One privacy case | Prepare a copy, Prepare a new copy; Download the copy, Check again | In the section, left | main; second | Exec; the last two also GM |
| One privacy case | Erase their records | In the section, left; asks first | danger | Exec |
| Privacy incidents | Back to privacy cases | Left, above the list | link | Exec, GM |
| Privacy incidents | Record incident | Right, above the list | main | Exec |
| One incident | All incidents | Header, first | second | Exec, GM |
| One incident | Board told, People told; Add step, Close incident | Header | main, main; second, second | Exec |

## 5. What each role comes to do

The order is by how often, most frequent first. No use has been measured, so **every order here is a guess**; the evidence is for the task itself.

| Role | Comes here to | Evidence |
|---|---|---|
| Executive | 1. Watch the agents and stop one, set its limit and how far it may go, and read its report before signing it off | PRD AI-04; `agents.killswitch`, `agents.autonomy.write`, `agents.promotion.signoff` |
| Executive | 2. Invite a person, change roles, help someone who cannot sign in, suspend a leaver and move their leads | PRD NFR-04; `admin.users.write`, `admin.roles.write` |
| Executive | 3. Look up who changed what | PRD RPT-05; `audit.read` |
| Executive | 4. See that leads, messages and Tally still arrive, and send a failed one again | PRD NFR-12, FIN-02; `admin.integrations.write` |
| Executive | 5. Answer a privacy case in time, record an incident | PRD NFR-05; `privacy.write` |
| Executive | 6. Set up, then seldom touch: company details, pipelines, lead forms, templates, documents, steps, checklists, terms, lenders | PRD CRM-05, CRM-06, CRM-09, CRM-01, WA-01, WA-02, PRJ-01, PRJ-03, FIN-04, CRM-08; the `…write` permissions for all companies |
| General Manager | 1. Look up who changed what in their company. 2. Read an agent's report and stop an agent. 3. Read privacy cases and incidents | `audit.read`, `agents.killswitch`, `privacy.read`; three entries here of 48 in the menu |
| Accounts | 1. Look up a change. 2. Add a GST rate or a split when a notification comes | `audit.read`; PRD SAL-02, NFR-07, `tax.rates.write`; two entries of 38 |
| Tele-callers and lead converters | 1. Say whether they are present for leads. 2. Their mobile number for calls, theme, password. 3. Their notices | PRD TEL-02, NFR-10; reached from the profile menu, no entry here |
| Sales Team Lead, Store Manager | The same as callers, as they too work on leads | `crm.lead.write` |
| Inventory Manager, Project Manager, Field Engineer, HR Admin | Theme, password, devices and notices only | No permission of this area in the seed; HR's four settings are the finance and HR audit's |

Project Managers live with the steps, checklists and document rules every day and cannot open the screens that define them (`projects.write` and `documents.write` for all companies are asked for). Whether they should at least read them is the owner's question.

## 6. What was not seen

- **Loading and error states:** the loading pictures were read in code, not seen on screen. Failed reads were seen on Lenders, Document requirements and call outcomes only.
- **Filled lists:** the seeded companies have no lender and no connected form, so those rows were read in code. Seen from the repository's pictures only: a linked Tally company, a new key, a report with triage proposals.
- **Dialogs not opened by this audit:** a stage's edit and archive, a partner's code, suspend, reactivate, change roles, reset, sign-ins, phones, Move all leads, the agent sign-off, Board told, a step, close an incident, Refuse and Mark answered. They were read in code or seen in the repository's pictures.
- **Roles:** the screens were opened as Executive, General Manager, Accounts and tele-caller. The menu was also read as Sales Team Lead, Store Manager and lead converter. Project Manager, Inventory Manager, Field Engineer and HR Admin were judged from their permissions.
- **Own pictures only measured:** where the repository already has a full-page picture, this audit's own copy was read by a script (height, buttons, target sizes, headings, sideways scroll) and only partly looked at; the repository's three pictures were looked at instead. The Accounts role's editor, most General Manager, Accounts and tele-caller pictures at 400 px, and the lower part of the role editor in dark were also measured only.
- **Irreversible actions** (turning off a connector or key, stopping all agents) were read in code and not pressed.
- **Assistive technology:** no screen reader, zoom to 400 %, high contrast or real phone was used. The date and time boxes follow the browser's own language, so they can look different on a person's computer.
- **The web interface guidelines** that the `web-design-guidelines` skill reads from a public site were not fetched, as an agent reaches no outside site; the screens were judged against `docs/08-design-system.md` and WCAG 2.2 AA.
- `/tally-checks`, the Agent Inbox and HR's settings belong to other areas.

## 7. Pictures opened

From `apps/web/e2e/__screenshots__`, each in `desktop-light`, `desktop-dark` and `phone`. They mask times and, in some, the menu.

- `admin.spec.ts`: companies, team-members, activity-log
- `agent-traces.spec.ts`: agent-runs, agent-run-trace
- `agents.spec.ts`: admin-agents
- `catalogue.spec.ts`: tax-rates, tax-rates-one-company
- `concierge.spec.ts`: concierge-report
- `copilot.spec.ts`: copilot-report
- `documents.spec.ts`: document-requirements
- `files.spec.ts`: branding-dialog
- `finance.spec.ts`: finance-payment-terms
- `integrations.spec.ts`: integration-health
- `lead-sources.spec.ts`: lead-sources
- `loans.spec.ts`: lenders-add
- `notifications.spec.ts`: notification-settings
- `phase6-reports.spec.ts`: orchestrator-report-kinds, orchestrator-review, sizing-report-kinds, sizing-report-spend, sizing-review
- `pipelines.spec.ts`: settings-pipelines
- `privacy.spec.ts`: privacy-case-copy-ready, privacy-erase-dialog
- `profile.spec.ts`: profile
- `projects.spec.ts`: project-steps
- `qc-costs.spec.ts`: checklists
- `roles.spec.ts`: roles
- `shadow-pack.spec.ts`: concierge-review, concierge-review-print, concierge-kinds, concierge-handoffs, concierge-spend, copilot-review, copilot-kinds, copilot-spend
- `tally.spec.ts`: tally-connector-card, tally-connector-key
- `tally-read-again.spec.ts`: tally-read-again-dialog, tally-read-again-row
- `tally-releases.spec.ts`: tally-release-form
- `triage.spec.ts`: triage-proposals
- `whatsapp-quotes.spec.ts`: whatsapp-templates

Taken by this audit on the seeded database, in light, dark and at 400 px: every screen of [section 2](#2-screens-and-scores), and the dialogs named *own* there. Six are kept in [`pictures/`](pictures/), where they show a finding that no picture of the repository shows.

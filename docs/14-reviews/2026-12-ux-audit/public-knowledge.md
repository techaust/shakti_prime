# Screen audit: public pages, Knowledge, Playbook, Ask, Talk to Shakti and the Agent Inbox

Area `public-knowledge` of the [audit brief](../../runs/phase7/ux-audit.md), 23-12-2026 (IST). It says what a person meets today and proposes nothing to build.

**How to read it.** A name such as `ask.png` is a picture in `apps/web/e2e/__screenshots__/{desktop-light,desktop-dark,phone}/<spec>/`. "Live" means seen on the running app (this branch's build, a freshly seeded local database, signed in as the role named). Code is cited from `apps/web/src/` as `file:line`. A guess is marked as one.

## 1. Summary

The screens share one set of components, read in plain words and hold up in dark and at 400 px. They lose marks for work they offer and then refuse, for pages that stop short of the thing the person came for, and for actions that sit in a different place on each screen. The worst five, in order:

1. **The Agent Inbox fills three roles' lists with work they may not do.** Accounts and the Inventory Manager each saw 45 cards and were refused on every kind tried; the Project Manager was refused on four of the six kinds it had (F1).
2. **A knowledge file's page does not show the file.** Except for a recording, there is nothing to read, open or download (F2).
3. **One stray press of A on the Playbook approves a rule**, with no question and no undo, and staff and assistants follow it from then on (F3).
4. **An inbox reply is approved without the customer's message in view**, and is edited in a one-line box whose help text is about something else (F4, F5).
5. **Ask forgets the open conversation** when a person follows a source and comes back, and on a phone hides the answer below the list of old conversations (F6, F7).

## 2. Screens and scores

"Weight" is the limit in `apps/web/js-budget.json`, then the last size its reason records, in kB of script. Every screen in this table has a baseline picture in light, dark and phone unless the row says otherwise.

| Screen | Kind of page | How it is reached | Weight | Score | The one change that would raise it most |
|---|---|---|---|---|---|
| Landing `/` | Public page | The site's address | 170 / 158.3 | 7 | Put sign-in first for staff, the only people who can use it, and shorten the rest |
| Sign in `/sign-in` | Form | Landing, any signed-out visit | 175 / 165.4 | 6 | Say whose sign-in it is: a logo and a way home |
| Forgotten password `/forgot-password` | Form | Sign in, landing | 175 / 165.4 | 6 | After sending, replace the instructions with the result |
| New password `/set-password` | Form | The emailed link | 175 / 164.2 | 5 | Give each end state (saved, expired) its own heading and a real button |
| Two-factor code `/two-factor` | Form | After the password | 175 / 166.3 | 6 | Change the heading with the form when a backup code is asked for |
| Two-factor set-up `/two-factor` | Form, several steps | First sign-in of a role that needs it | 175 / 166.3 | 5 | Split the one long page into numbered steps |
| Privacy notice `/privacy` | Public document | Landing, sign in | 167 / 158.8 | 6 | A date and a list of sections at the top |
| Knowledge `/knowledge` | List with a search | Menu | 204 / 203.0 | 5 | Let a result and a file open the thing itself |
| Knowledge file `/knowledge/files/[id]` | Detail | The file's title | 204 / 202.6 | 3 (a recording: 6) | Show or open the document. No baseline of a document's page |
| Playbook `/knowledge/playbook` | List beside a review | Menu | 211 / 209.7 | 5 | Take the page-wide A key away from a decision that cannot be undone |
| Ask the Business `/ask` | Conversation | Menu | 205 / 203.9 | 5 | Keep the open conversation in the address |
| Talk to Shakti `/voice` | Form, then a live page | Menu | 206 / 204.8 | 5 | Ask only what the chosen kind of talk needs |
| Agent Inbox `/inbox` | List of decisions | Menu and top bar | 211 / 210.2 | 4 | Show each role only what it may decide |

**Tokens and components.** Buttons, fields, selects, dialogs, badges and empty states come from `@shakti/ui` on every screen. Two exceptions matter: a colour name that does not exist (F8) and a focus style of its own on the Playbook's list (F34).

**Weight.** By the sizes last recorded (none was measured for this audit) every entry is inside its limit, but the six signed-in ones have 0.8 to 1.4 kB left, so any addition to one of them needs weight taken off first.

**Menu.** Five of these screens have an entry of their own in the same flat list (`nav.ts:113`, `:258-295`). Knowledge, Playbook, Ask and Talk are four neighbours about one subject; the Inbox is in the menu and the top bar. An Executive's menu held 74 links live, a tele-caller's 18. See F9 and F10.

## 3. Findings

### High

| No. | Screen | Where | What a person struggles with |
|---|---|---|---|
| F1 | Inbox | [Picture](pictures/public-knowledge-inbox-refused.png), [quote card](pictures/public-knowledge-inbox-quote-card.png); live; `packages/db/seeds/role-permissions.ts:333`, `:348` | Accounts and the Inventory Manager see a badge of 45 and an Approve button on each card, and Approve answers "You don't have access to this" for every kind there (reply, task, customer details, late step, documents, site visit, draft quote); for the Project Manager it worked only for documents and site visits. The 12 draft-quote cards show all three roles the same red line before they touch anything. |
| F2 | Knowledge file | [Picture](pictures/public-knowledge-file-page.png); `components/knowledge/knowledge-file-screen.tsx:126-200` | The title of a Word document, PDF, photo or workbook opens a page holding only its company, readers and kind, so a person who wants to read the file cannot, anywhere in Knowledge. |
| F3 | Playbook | Live; `components/knowledge/playbook-screen.tsx:217-231` | With nothing but the page in focus, one press of A approved a new rule at once; a person who presses it by accident has changed what staff and customer-facing assistants say, and must retire the rule to take it back. The keys cannot be turned off (WCAG 2.2, 2.1.4). |

### Medium

| No. | Screen | Where | What a person struggles with |
|---|---|---|---|
| F4 | Inbox | `agent-inbox.png`; live | The card for a WhatsApp reply shows the reply but not the message it answers, so a careful person must open the customer for each card, and a busy one approves blind. |
| F5 | Inbox | [Picture](pictures/public-knowledge-inbox-edit-phone.png); `components/agents/edit-suggestion-dialog.tsx:122-129` | A reply of up to 600 characters is edited in a single-line box that shows about 40 of them on a phone, under the help text "Leave it empty for no note", which is about a task and not a reply. |
| F6 | Ask | [Picture](pictures/public-knowledge-ask-after-back.png); live; `components/ask/ask-screen.tsx:401`, `:447` | Opening a source leaves the page, and Back returns to "New conversation": the answer must be found again in the list, and the question box can hold the typed words while Ask stays greyed out. |
| F7 | Ask, phone | [Picture](pictures/public-knowledge-ask-phone.png); live | With nine conversations the question box started 1,008 px down an 860 px screen, and opening an old conversation left the list on screen with its answer below the fold. |
| F8 | Ask, Talk | `ask.png`, `voice-live.png`; `components/ask/ask-screen.tsx:345`, `:372`, `components/voice/voice-screen.tsx:491` | `bg-surface-muted` names no token, so the person's own words have no bubble in any theme; on a phone in Talk they line up on the left like Shakti's, and who said what must be read from a small label. |
| F9 | Menu | `nav.ts:258-295`; live | Four entries in a row (Knowledge, Playbook, Ask the Business, Talk to Shakti) all promise answers about how the business works, and Talk's first choice is "Ask about the business"; a person has to learn which one to try. |
| F10 | Playbook, Knowledge | `components/knowledge/knowledge-screen.tsx`; pictures | The Playbook's address is inside Knowledge, and its rules are drafted from Knowledge files, yet neither screen links to the other. |
| F11 | Knowledge, Playbook, Inbox, Talk | Pictures; `knowledge-screen.tsx:144`, `playbook-screen.tsx:287-301` | The page's main action is in a new place each time: Add a file halfway down beside the word Files, New rule at the end of the filter row, a decision inside each inbox card, End talk beside a heading; none is in the page header. |
| F12 | Knowledge | Live, as Executive | Search and Add a file are both the solid main button, so neither reads as the thing to do first. |
| F13 | Knowledge | `knowledge.png`; `components/knowledge/knowledge-screen.tsx:380`; `screens/ask.ts:60` | A result says "From Solar pump care" as plain text, and a file cited in Ask opens the Knowledge list, so in both places the person must look for the file by eye. |
| F14 | Knowledge | Live; `components/knowledge/knowledge-screen.tsx:154-262` | The file list has no search by name, filter or sort, so with more than a page of files a person presses Load more until the title turns up. |
| F15 | Knowledge | Live; `packages/domain/src/queries/knowledge/vault.ts:115-131` | A search for nonsense words answered "3 passages found": the closest passages are shown however far they are, so a person cannot tell a match from a miss. (Seen with the journeys' stand-in for the search model; the code sets no limit either way.) |
| F16 | Inbox | Live: 48 cards, 13,240 px tall in light and 26,072 px on a phone | One list, newest first, with no count on the page, no filter by kind or company, no grouping and no way to decide several alike cards together, so the urgent one is found by scrolling. |
| F17 | Inbox | `orchestrator-visit-card.png`, `sizing-suggestion-card.png`, `voice-command-cards.png` | What to do next changes shape per card: Approve, Edit and Reject buttons on one; a text link plus a Dismiss button on another, where the only button is the one that throws the work away. |
| F18 | Inbox | Live; `components/agents/inbox-screen.tsx:131` | Approve and Reject take effect at once, by click or by the A and R keys, and the message that follows has no Undo; Reject asks for no reason, and no screen here shows what was decided. |
| F19 | Playbook | `playbook.png`; `components/knowledge/playbook-review.tsx:123-127` | Approve is greyed out with no reason beside it; the person must read on to a comparison further down to learn that a clash has to be settled first. |
| F20 | Playbook, phone | Live; `components/knowledge/playbook-screen.tsx:322-324` | Choosing a rule changes the review under the whole list without moving to it (657 px down with two rules), so with a long list nothing seems to happen. |
| F21 | Talk | `voice-start.png`; `components/voice/voice-screen.tsx:399` | Start talking stays greyed out until the recording question is answered, though the line above says a recording is kept only for a Teach talk; it is asked again before every talk of any kind. |
| F22 | Talk | `voice-command-decided.png`, `voice-command-gm.png` | A confirmed card stays under "Waiting for you to confirm", and nothing opens the callback or lead it changed. |
| F23 | Ask | Live; `components/ask/ask-screen.tsx:310-323` | While Ask works the question stays in the box and the thread does not move; when the answer comes, screen readers are told nothing and focus falls to the page (WCAG 2.2, 4.1.3). |
| F24 | Ask | `ask.png`; `components/ask/ask-screen.tsx:365-380` | A large card reads "₹0.00" with no word for what it is a sum of. |
| F25 | Ask, Knowledge, Playbook, Talk | [Picture](pictures/public-knowledge-no-loading.png), taken with replies held back 4 seconds; no `loading.tsx` in `app/(bos)/ask`, `knowledge`, `voice` | On a slow line a press on the menu shows the old screen with no sign that anything started (almost a second in, it was still Home). The Inbox has a loading state. |
| F26 | Sign in, forgotten, new password, two-factor | All public baselines but landing and privacy; `components/form.tsx:151` | No logo, company or product name and no link home: someone who arrives from an email link has nothing that says this is Shakti Prime. The privacy notice and landing page each have a different header again. |
| F27 | New password | [Picture](pictures/public-knowledge-password-saved.png); `set-password-expired.png` | Once the password is saved the page still says "Choose your password" with the rules, and the way on is a small underlined link; an expired link shows the same heading and rules above "This link has expired". |
| F28 | Two-factor set-up | `two-factor-scan.png`; live | The square, a long key, ten backup codes and the code box are one page without steps, still headed by "confirm your password to begin"; nothing checks that the codes were kept, and there is no way out but the browser's Back. |
| F29 | Two-factor set-up, phone | Live | On the phone that holds the authenticator app the square cannot be scanned and no link opens the app, so a 52-character key is copied across by hand or by Copy key. |
| F30 | Names | `messages/en.json`; pictures | One helper is an "agent" (menu, Inbox), an "assistant" (Playbook, Knowledge, landing), or a name staff were never taught ("WhatsApp Concierge", "Caller Co-pilot", "Project Orchestrator"); one place is "Knowledge" and "the Knowledge Vault". |

### Low

| No. | Screen | Where | What a person struggles with |
|---|---|---|---|
| F31 | Inbox | `agent-inbox.png`; `components/agents/inbox-screen.tsx:165` | A paragraph of keyboard keys comes before the first card, five lines of it on a phone, which has no such keys. The Playbook shows its keys on a phone too, and "A to approve" to a General Manager, who cannot approve. |
| F32 | Inbox | `orchestrator-documents-card.png` (all three) | The card says Step twice. |
| F33 | Inbox, Knowledge, phone | Live, measured at 400 px | Open customer and Open project are 22 px tall and file titles 19 px, against the design's 44 px on a phone; they pass WCAG's 24 px rule only by the space around them (a judgement, not measured). |
| F34 | Playbook | `components/knowledge/playbook-screen.tsx:327` | The chosen rule differs from the others only by the colour of its border, and focus here is drawn differently from the rest of the app. |
| F35 | Playbook, Inbox | Live, as General Manager and Sales Team Lead | An empty Inbox says "Nothing is waiting for you" under a paragraph of keys for cards that are not there. On the Playbook, with no rules at all the list says "No rules match these choices", as if a filter hid them, and offers no first step. |
| F36 | Knowledge | Live | "Shakti Supreme", "All staff" and "Recording, 1 passage" stand without visible labels, and "passage" is not a word staff use. |
| F37 | Knowledge | Live | Read again and Archive sit with equal weight on every file, though one is harmless and the other cannot be undone (its dialog says so). |
| F38 | Knowledge | Live; add-file dialog | The dialog opens with three sentences and ends with a dense line of formats and sizes; on a phone Cancel falls below the fold. |
| F39 | Knowledge recording | `knowledge-recording.png` | Back to Knowledge is a button on the right (first on a phone) with no trail of where the page sits, and a 14-row box holds a two-line transcript. |
| F40 | Ask | Live | An empty page offers no example question; the box says only "Your question". |
| F41 | Ask | `ask.png` | A first question appears three times: in the list, as the heading and in the thread. |
| F42 | Ask | `ask.png`; live | Delete is the only button at the top of an answer; its question replaces it in line, not in the dialog Knowledge and the Playbook use. |
| F43 | Talk | Live, weak connection | On a phone Hold to talk ended up below the captions, out of reach of a person reading the latest answer; the box to type in appears only when the line is weak. |
| F44 | Talk | `voice-start.png` | The opening line names asking and teaching but not the third choice, telling Shakti what to set up. |
| F45 | All | Pictures; `packages/ui` page widths | Knowledge and the Inbox keep to the detail width while Playbook, Ask and Talk fill the screen, so the page edge jumps between neighbours on a wide monitor. |
| F46 | Sign in | `sign-in-wrong-password.png`; `components/form.tsx:42-60`, `:132` | The error is plain red text below the bot check with no icon, the form jumps up to make room, and the cursor goes to Email though the emptied box is Password. |
| F47 | Public forms | Live; `app/(public)/sign-in/page.tsx:45` | Links have four looks (plain, medium weight, underlined, underlined and medium); Privacy notice is 20 px tall beside a 36 px neighbour. |
| F48 | Two-factor code | Live | The backup-code form is still headed "Enter the code from your authenticator app", and loses the Back to sign in link the other form has. |
| F49 | Forgotten password | Live | After Send link the first paragraph still says "Enter your work email", with no box to enter it in and no way to send again but going back. |
| F50 | Landing | `landing.png` (3,191 px on a phone) | Staff sign in is offered three times on a long page about features staff already have; the four companies share one icon, and picture tops do not line up across the three cards. |
| F51 | Landing, privacy | `components/privacy/grievance-contact-list.tsx` | The grievance officer's email and phone are plain text in one line, so nobody can press them. |
| F52 | Privacy | `privacy-notice.png` | No date or version, no list of sections, no skip link and no footer. |
| F53 | Any of the area's screens | Live, as HR Admin; `app/not-found.tsx:8` | A person without access who follows a colleague's link is told the link "may be old or typed wrongly", not that their role lacks the screen. The page also nests one main region in another. |
| F54 | Top bar, phone (area `shell`) | `knowledge-recording.png`, `voice-start.png`, `voice-command-gm.png` | The company switcher's arrows lie over the search icon, and "Shakti Supreme" touches it. |

## 4. Actions

"Main" is the solid button, "secondary" the outlined one, "quiet" one without an outline. Roles come from `packages/db/seeds/role-permissions.ts`.

| Screen | Action | Where it sits today | Look | Who sees it |
|---|---|---|---|---|
| Landing | Staff sign in | Header; hero; closing band | Secondary; main; main | Everyone |
| Landing | Forgot your password?; Privacy notice | Closing band; footer | Link | Everyone |
| Sign in | Sign in | Under the bot check, full width | Main | Everyone |
| Sign in | Show password | In the box | Icon | Everyone |
| Sign in | Forgot your password?; Privacy notice | Under the button | Link (two looks) | Everyone |
| Forgotten password | Send link; Back to sign in | Under the box | Main; link | Everyone |
| New password | Save password; Go to sign in (after) | Under the boxes; in the text | Main; underlined link | Holder of a link |
| New password, expired | Ask for a new link; Back to sign in | Under the text | Links | Holder of a dead link |
| Two-factor code | Confirm; Use a backup code / Use the app code; Back to sign in | Under the box | Main; underlined link; link | Executive, General Manager, Accounts, and anyone who set it up |
| Two-factor set-up | Begin setup; Confirm | Under each box | Main | The same roles, once |
| Two-factor set-up | Copy key; Copy codes; Download codes | Under the key (full width); under the codes | Secondary | The same roles, once |
| Privacy | Shakti Prime home | Top left | Link | Everyone |
| Knowledge | Search | Beside the box | Main | All staff roles |
| Knowledge | Open a file (its title) | On the file | Link | All staff roles, for files they may read |
| Knowledge | Add a file | Beside the heading Files | Main | Executive, General Manager |
| Knowledge | Read again; Archive | On every file, bottom left | Secondary | Executive, General Manager |
| Knowledge | Load more | Under the list | Secondary | All staff roles |
| Knowledge file | Back to Knowledge | Header, right | Secondary | All staff roles |
| Knowledge recording | Play, or open if it cannot play; Save transcript | Left column; under the transcript | Player, secondary; main | Play: readers. Save: Executive, General Manager |
| Playbook | Draft from a file; New rule | End of the filter row | Secondary; main | Executive, General Manager |
| Playbook | Approve (also the A key) | In the review, under the rule | Main | Executive |
| Playbook | Edit; Retire | Beside Approve | Secondary | Edit and retiring a draft: Executive, General Manager. Retiring an approved rule: Executive |
| Playbook | Not a clash; Retire the other rule | Under the two rules compared | Secondary | Executive |
| Playbook | Next, previous rule (J, K) | Keys only, on the whole page | None | Executive, General Manager |
| Ask | Ask | Under the box | Main | Executive, General Manager, Sales Team Lead, Inventory Manager, Project Manager, Accounts |
| Ask | New conversation; open one; Show older | Left column (first on a phone) | Secondary; row; quiet | The same |
| Ask | Delete, then Delete for good or Keep it | Beside the conversation's heading | Secondary; red, secondary | The same |
| Ask | Open a source | A number in the answer and the list under it | Link | The same |
| Talk | Start talking | End of the form | Main | Executive, General Manager |
| Talk | End talk; Turn on sound | Beside Your talk; in the notice | Secondary | The same |
| Talk | Hold to talk; Send | Under the captions, on a weak line only | Main; secondary | The same |
| Talk | Make drafts; Save draft | Under the captions; on each draft | Secondary; main | The same |
| Talk | Confirm; Discard | On each card | Main; secondary | The same |
| Inbox | Approve; Edit (Change on a draft quote); Reject | Bottom of the card | Main; secondary; quiet | Executive, General Manager, Sales Team Lead, both tele-callers, Store Manager, Inventory Manager, Project Manager, Accounts. Approve then also needs the right to do the work itself (F1) |
| Inbox | Open customer or Open project | Beside the name, or in the action row on "Suggest" cards | Link | The same |
| Inbox | Open in quote builder; Dismiss; Done | Bottom of a "Suggest" or passed-on card | Link; button | The same |
| Inbox | Show more | Under the list, past 50 cards | Button | The same |
| Inbox | Move and decide by key (J, K, A, E, R, O, D) | Keys only, while the list has focus | None | The same |

## 5. What each role comes to do

The order is a judgement from the evidence named; no usage figures exist, since nothing is deployed. Everyone signs in; Executive, General Manager and Accounts also give a code.

| Role | Most frequent first | Evidence |
|---|---|---|
| Tele-callers (both) | 1. Clear their own suggestions: replies, tasks, customer details, draft quotes. 2. Look up an answer while a customer is on the line | `agents.inbox.act` own; 24 cards (caller) and 12 draft quotes (converter) live; `knowledge.vault.read.staff`. The second is a guess: PRD AI-01 gives the search, not how often |
| Sales Team Lead | 1. Clear the team's suggestions. 2. Ask about leads, quotes and targets. 3. Search Knowledge | `agents.inbox.act` and `knowledge.ask` at team scope; PRD AI-02 |
| Store Manager | 1. Clear their own suggestions. 2. Search Knowledge | `agents.inbox.act` own |
| General Manager | 1. Clear the company's suggestions. 2. Ask, typed or aloud. 3. Draft rules and add files | `agents.inbox.act`, `voice.use`, `knowledge.playbook.draft`, `knowledge.vault.write`; blueprint §9.1, §9.2 |
| Executive | 1. Ask about the business, typed or aloud. 2. Approve rules. 3. Teach Shakti, and add files. 4. Oversee the Inbox | The only holder of `knowledge.playbook.approve`; blueprint §9.1, §9.2; PRD AI-01 to AI-03. Placing the Inbox fourth is a guess |
| Project Manager | 1. Decide late steps, document requests and site visits. 2. Ask about projects. 3. Search Knowledge | Orchestrator cards in `orchestrator-*.png`; those decisions worked live |
| Accounts | 1. Ask about orders and payments. 2. Read files for management. The Inbox gave nothing they could decide | `knowledge.ask` entity, `knowledge.vault.read.management`; F1 |
| Inventory Manager | 1. Ask about stock and orders. 2. Search Knowledge. The Inbox gave nothing they could decide | `knowledge.ask` entity; F1 |
| Field Engineer, HR Admin | Search Knowledge only | `knowledge.vault.read.staff`; HR Admin's visits to the other four screens were answered "We couldn't find this screen" live |
| The public | Read the privacy notice, or find the grievance officer | PRD NFR-05 |

## 6. What was seen, and what was not

**Baseline pictures opened, each in light, dark and phone:** `landing`, `sign-in`, `sign-in-wrong-password`, `forgot-password`, `set-password`, `set-password-expired`, `two-factor-enrol`, `two-factor-scan`, `two-factor-verify`, `privacy-notice`, `ask`, `knowledge`, `knowledge-recording`, `playbook`, `voice-start`, `voice-live`, `voice-command-cards`, `voice-command-decided`, `voice-command-gm`, `agent-inbox`, `orchestrator-late-card`, `orchestrator-visit-card`, `orchestrator-documents-card`, `sizing-suggestion-card`.

**Seen live, with no baseline picture today:** the sent, saved, mismatched and wrong-code states of the public forms and the backup-code form; Knowledge as Executive with its Add and Archive dialogs; a document's own page; the Playbook's New rule, Retire the other rule and Draft from a file dialogs, its empty list, and the General Manager's view of it; Ask before the first question, while working, failing, limited, deleting and with a long list; Talk on a weak line, with drafts and after it ended; the Inbox when empty, its edit dialog and a refused approval. Most were taken in light, dark and at 400 px. Only in light: the refused approvals, the draft-quote card as Accounts, Ask failing, limited, deleting and after Back, the slow page change, the Playbook's A key and the screens a role lacks. In light and at 400 px only: Archive, and the General Manager's views.

**Conditions.** The eight pictures beside this file show the journeys' seeded records; the conversations in the two Ask pictures were typed for this audit. The AI answers came from the journeys' stand-in, so the wording of answers is not judged, and the live talk's messages were supplied to the page, with no real voice.

**Not seen, and why:**

- Each screen's error page: no failure was forced on a page load. Ask's own error was seen.
- An enquiry passed on to a person in the Inbox: read in code only.
- Talk when it is not set up, when the day's minutes are used, or when the microphone is refused: read in code only.
- A PDF, photo or workbook in Knowledge, and one being read or that could not be read: the seed holds a Word document and recordings. F2's claim for the other kinds is from the code.
- The bot check itself: the journeys' stand-in replaces it, so its size and place are not judged.
- A screen reader, 200 % zoom and forced colours: not run. Accessibility findings come from the keyboard, measured sizes, headings and code. No screen in the area needs dragging; the file box also has a button. Headings ran in order on the five signed-in lists. Pages did not scroll sideways at 400 px, nor the landing, sign-in and privacy pages at 320 px.
- The web interface guidelines the `web-design-guidelines` skill reads from the internet: not fetched. The design system and WCAG 2.2 were used.

# Visual audit: leads and customers

The area `leads` of [the visual audit](../../runs/phase7/ux-audit.md), made on 23-12-2026 on the slot's own database with the seeded records. Paths under `apps/web/src/` are shortened to start at `components/`, `screens/`, `actions/` or `app/`. A picture named `<spec>/<name>` is in `apps/web/e2e/__screenshots__/<project>/<spec>.spec.ts/`; "own picture" is in [pictures/](pictures/).

## 1. Summary
The worst five problems, in order:
1. **A Sales Team Lead with several companies sees only their own leads in the list, under a line that says "The leads you can see".** The board showed 7 leads of the same company while the list showed 1 (L1).
2. **Nobody can narrow the leads list:** no search, no filter by owner, stage or company, and no owner column, so leads nobody holds cannot be found (L2).
3. **A lead has no page of its own.** Its name opens the customer, where it cannot be moved, handed over, won or lost; those actions are only in a card's "..." menu on the board (L3).
4. **The converter's "What to do next" list is broken:** names are cut, and on a phone the rows lie over each other (V1).
5. **Merging two customers of one name shows two identical choices,** so the wrong record can be kept (D1).

On the owner's two problems: the area takes 9 menu entries for an Executive, a GM and a Sales Team Lead, 4 of them (New lead, Walk-in customer, Duplicates, Lead converters) not places of daily work of their own; and the main action of a customer is spread over the page while the accent button is "Edit details" (C1).

## 2. The screens
Weight is the last measured size against the limit in `apps/web/js-budget.json`, in kB. Pictures: L light, D dark, P phone. Every loading state is the shared skeleton (`components/screens/screen.tsx`), seen in code only; every error is `FailureMessage`.

| Screen | 1 Tokens, components | 2 Layout | 3 Actions | 4 Menu | 5 Words and states | 6 Accessibility | 7 Weight | 8 Pictures | 9 Score, and the one change |
|---|---|---|---|---|---|---|---|---|---|
| Leads list `/leads` | Shared grid; score is a disclosure drawn as a link | List; two rows of buttons above the grid | Add lead is clear; none on a row | Own entry, right | Empty seen; error not seen | Name and phone links 16 to 19 px high | 260.6 of 262 | L D P | **4**: search and filters, with the owner shown |
| Leads board `/leads/board` | Shared board | Board; its own company picker | All in a card's menu | Inside Leads, right | Empty columns seen; error not seen | Dragging has the menu as its alternative | 237.2 of 238 | L D P; no menu or dialog | **6**: open a lead's own page or sheet from the card |
| New lead `/leads/new` | Shared fields | Form, 720 px | Save lead clear | Own entry; belongs in Leads | Error seen: vague, one field at a time | Focus goes to the field in error | 202.1 of 203 | L D P (two roles) | **5**: say what is missing under every field |
| Walk-in `/leads/walk-in` | Shared fields | Form; no way back | Save walk-in clear | Own entry; belongs in Leads, first for the counter | Error seen: as New lead | Focus starts on the first box | 202.0 of 203 | L D P | **6**: one form with New lead, short first |
| Calling `/calling` | Own panels and key hints | Workspace, long | No accent button at the start | Own entry, right for callers | Empty and refused seen | Single-letter keys cannot be turned off | 216.2 of 217 | L D P; no team view | **5**: next lead by itself after a saved call |
| Converting `/converting` | The next-step rows fight the shared button | Workspace, opens empty | None stands out | Own entry; near-twin of Calling | Empty seen | As Calling | 219.5 of 220 | L D P (board, quote); no team view | **4**: mend the next-step list and open on its first row |
| Messages `/messages` | Shared | List and thread | Two "Send" buttons with a draft | Own entry, right | Empty seen; a thread loads blank | On a phone a tap changes what is off screen | 213.0 of 214 | L D P | **5**: on a phone, open the chat as a screen |
| Customers `/customers` | Shared grid | List with search | Search is the accent button | Own entry, right | Empty and no match seen | As the leads list | 245.2 of 246 | L D P | **6**: answer a short search instead of ignoring it |
| Customer page `/customers/[accountId]` | Two styles of empty section | Detail; up to 13 sections in one scroll | Scattered; accent on Edit details | Reached from lists, right | Empty seen; Contacts blank with none | Tag's remove button is 20 px | 211.2 of 212 | L D P (page, sizing, documents, agent cards) | **4**: one action bar for call, message, quote and stage |
| Duplicates `/duplicates` | Filter drawn as accent buttons | List of cards | Merge clear | Own entry; belongs in Customers | Empty seen | Sound | 206.5 of 207 | L D P, empty only | **5**: tell the two records apart |
| Lead converters `/converters` | Shared grid | Settings page in the daily menu | Two ghost actions on every row | Own entry; belongs in settings or the team's page | Sound but long | Checkboxes 16 px, with their labels 24 px apart | 246.1 of 247 | none; own pictures L D P | **5**: show each person's open leads beside the limit |

Every page of the area is within 1.5 kB of its limit, so any addition needs weight taken out first.

### Pictures opened
Each in `desktop-light`, `desktop-dark` and `phone`:
- `leads/`: `leads-list`, `leads-board`, `leads-new-teleCaller`, `leads-new-teamLead`; `walk-in/leads-walk-in`
- `calling/calling`; `click-to-dial/call-bar-ended`; `copilot/copilot-panel`; `screen-pop/`: `screen-pop-several`, `screen-pop-customer`, `screen-pop-new-lead`
- `converting/`: `converting-board`, `converting-quote`; `messages/messages`; `concierge/concierge-draft`
- `customers/`: `customers-list`, `customer-account`, `customer-sizing`; `documents/customer-documents`; `sizing-agent/sizing-suggestion-card`; `visits/`: `visit-book-from-free-times`, `visit-chat-offer-and-confirmation`, `visit-assistant-proposal`
- `duplicates/duplicates`

Own pictures committed: [converters, light](pictures/leads-converters-light.png), [dark](pictures/leads-converters-dark.png) and [phone](pictures/leads-converters-phone.png); [the list](pictures/leads-team-list.png) and [the board](pictures/leads-team-board.png) of one team lead; [an empty new lead saved](pictures/leads-new-lead-error.png); [a refused call outcome](pictures/leads-calling-refused.png). Others were taken and looked at but not kept, because a picture in the repository or a line of code shows the same, or because they held a record that is not seeded: the board's menu and Assign dialog, the merge dialog and a duplicate card, both team views, the converters' two dialogs, and the lists as an Executive, Accounts and a Store Manager.

## 3. Findings

### Leads list
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| L1 | high | [list](pictures/leads-team-list.png), [board](pictures/leads-team-board.png); `actions/crm.ts:145`, `packages/db/src/context.ts:92` | With "All companies" chosen, a Sales Team Lead's list leaves out their team's leads without saying so (a team counts only when one company is read), so they believe the team has 1 lead when it has 7. |
| L2 | high | `leads/leads-list`; `packages/contracts/src/dto/reads.ts:58` | There is no search, filter or owner column, so a team lead cannot find leads nobody holds, one caller's leads or one stage; "Views" saves only columns and order. |
| L3 | high | `components/leads/leads-screen.tsx` (customer column), `components/leads/lead-board-screen.tsx:489` | A click on a lead opens the customer, where its stage, owner and result cannot be changed, so a person must know to go to the board, choose the right line of business and find the card again. |
| L4 | medium | `leads/leads-list` | Customer and Contact repeat one name, Status says "Open" and Score says "50" on most rows, while the village, the owner and the next call are absent, so the row does not help choose whom to work on. |
| L5 | medium | `leads/leads-list`, phone | Two rows of buttons come before the first lead and a card is seven lines, so a phone shows about two leads at a time. |
| L6 | low | `leads/leads-list` | The score is blue like a link but unfolds a note inside the row; a do-not-disturb number is plain text with no word why it cannot be called. |
| L7 | low | `components/leads/view-switch.tsx:12` | List and Board are two buttons beside the accent button; Calling and Converting do the same, Duplicates and Documents use the accent colour for the chosen one, and Converting also has tabs, so "which one am I on" looks different on each screen. |

### Leads board
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| B1 | medium | `leads/leads-board`; `screens/lead-board.ts:58` | The board shows one line of business at a time and picks the first; an Executive's opened on "Commercial EPC" with no leads (seen), which reads as "there are no leads" though other lines have many. |
| B2 | medium | `screens/lead-board.ts` (`cardActions`) | "Mark as won" is offered on every open lead, though a lead without an accepted quote or a confirmed order is refused after the person confirms. |
| B3 | medium | `leads/leads-board` | A card has no phone number or call action, and the board no owner filter or search, so a caller cannot work from it and a team lead cannot look at one person. |
| B4 | medium | `leads/leads-board`; [the board](pictures/leads-team-board.png) | The page's Company box stands under the top bar's company switcher and may say something else ("Shakti Supreme" under "All companies"). |
| B5 | low | `leads/leads-board`, phone | "Drag a card to another stage" is said on a phone, which shows one stage and where only the menu works. |
| B6 | low | `components/leads/board-dialogs.tsx:41` | "Assign to someone" lists names without who is present or how many leads each holds, and opens with the keyboard on Cancel; "Follow up later" does not say when the lead comes back. |

### New lead and walk-in
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| N1 | high | [picture](pictures/leads-new-lead-error.png); `apps/web/messages/en.json:99` | Saving with several boxes empty marks one box with "Some details are missing or incorrect", so the person learns of each missing thing one try at a time and is never told what is wanted; Walk-in marks "Interested in" while the empty name and number above it look fine. |
| N2 | medium | `leads/leads-new-teleCaller` | Nothing says which of up to 13 boxes must be filled. |
| N3 | medium | `components/leads/new-lead-form.tsx:118` | After saving, the person lands on the list, not on the lead, and must find it to call, size or quote. |
| N4 | medium | `components/leads/new-lead-form.tsx`, `components/leads/walk-in-form.tsx` | Two forms and two menu entries do one job, and name one field "Line of business" and "Interested in". |
| N5 | medium | `components/leads/walk-in-form.tsx:47` | The consent tick is not shown until the client's wording exists, so the counter cannot record consent on this form, which CRM-01 asks for; without it the customer gets no service calls. |
| N6 | low | `leads/leads-new-teleCaller` | The same thing is "New lead" in the menu, "Add lead" on the button, "Add a lead" as the title and "Save lead" at the end. |
| N7 | low | `components/leads/new-lead-form.tsx:292` | Cancel drops everything typed without asking; Walk-in has no way back at all. |

### Calling
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| K1 | medium | `components/calling/calling-screen.tsx:295` | After an outcome is saved the same lead opens again, so the caller presses Next lead after every call, all day. |
| K2 | medium | [picture](pictures/leads-calling-refused.png); `components/calling/calling-screen.tsx:453` | An outcome that is refused says so under the outcome buttons, below the edge of a 1280 × 800 screen: the caller pressed "Switched off", sees nothing happen and may believe the call is saved. |
| K3 | medium | `screens/calling.ts:20` and `:56` | One press of a number saves an outcome that needs no detail (8 hands the lead to a converter) with no undo, and the keys cannot be turned off (WCAG 2.1.4), so a stray key changes a customer's record. |
| K4 | medium | `calling/calling`, phone | The search and the whole queue come before the open lead, and the outcomes after a long block of calling rules, so a caller on a phone scrolls for each call. |
| K5 | medium | `calling/calling` | Nothing stands out as the next thing to do: with no phone line set up there is no accent button, and "Show number" looks like every other button. |
| K6 | medium | `components/calling/calling-parts.tsx:46` | The number that "Show number" gives is plain text, so on a phone it cannot be tapped to call, though the leads list and the customer page allow it. |
| K7 | medium | `components/calling/call-bar.tsx:206`, `screens/converting.ts:51` | `C` places a call in Calling and sets a callback in Converting; a person who does both will press the wrong one. |
| K8 | low | `components/calling/calling-screen.tsx:153` | The script card says on every lead that there is no script yet, and three Co-pilot parts say they are empty; four dead blocks per lead. |
| K9 | low | `components/calling/calling-screen.tsx:79` | "3 leads to call" counts the leads loaded so far, not the queue, so a long queue looks shorter than it is. |
| K10 | low | `components/calling/calling-parts.tsx:186` | One typed character and Enter does nothing and says nothing; the search has no button for a phone. |
| K11 | low | `calling/calling`, `converting/converting-board`, phone | Keyboard hints (N, D, 1 to 9, J, K) fill the introduction on a phone that has no keyboard. |
| K12 | low | `components/calling/calling-screen.tsx:396` | Focus moves to the lead's name with its ring removed, so a keyboard user does not see where they are (WCAG 2.4.7). |

### Converting
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| V1 | high | `converting/converting-board`, all three, worst on phone; `components/converting/lead-board.tsx:48`, `packages/ui/src/button.tsx:85` | In "What to do next" the name and the reason stand side by side and the name is cut; on a phone the rows lie over each other, so the list that says what is urgent cannot be read. |
| V2 | medium | `converting/converting-board` | The screen opens with no lead chosen, where Calling opens the first one; on a phone the open lead comes under the search, the next steps, all the leads and the shortcuts. |
| V3 | medium | `components/converting/lead-workspace.tsx:291` | The WhatsApp panel, often empty, pushes Calls, Sizing and Quote down the page. |
| V4 | medium | `app/(bos)/converting/page.tsx` (team view) | "My team" lists every person, callers too, and says how many leads wait to be called, not how many each converts or what is late, and it is a list of cards where Calling has a table for the same people. |
| V5 | low | `converting/converting-board` | Badges such as "Sent" and "2.7 kWp" carry no word for what they are (the quote's state, the size). |

### Messages
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| M1 | high | `screens/messaging/messages-screen.tsx:37` and `:140` | A chat stays under "Chats waiting for a reply" after it is answered, and new chats do not appear, until the page is loaded again, so a person cannot tell who still waits. |
| M2 | high | `messages/messages`, phone; `screens/messaging/messages-screen.tsx:74` | On a phone the thread is under the whole list: a tap on a chat colours the row and changes a part of the page out of sight (seen with 12 chats). |
| M3 | medium | `messages/messages` | A row shows no words of the message and no waiting time, and the newest is first, so the customer who has waited longest sinks. |
| M4 | medium | `screens/messaging/whatsapp-thread.tsx:76` | The customer's name in the chat is not a link, so the person must search for the customer to see the lead or make a quote. |
| M5 | medium | `screens/messaging/messages-screen.tsx` | Only waiting chats are listed; an answered one is reached only through the customer's page. |
| M6 | low | `concierge/concierge-draft` | With a drafted reply there are two "Send" buttons, one for the draft and one for the person's own words. |
| M7 | low | `screens/messaging/whatsapp-thread.tsx:64` | While a chat loads its place is blank, with no skeleton. |

### Customers and the customer page
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| C1 | high | `customers/customer-account`; `components/customers/account-screen.tsx:170` | The accent button is "Edit details", a rare task; "Make a quote" is grey text inside the Leads section, calling is a number inside Contacts, and moving, handing over or closing the lead is not on the page at all. |
| C2 | medium | `customers/customer-account`, `documents/customer-documents` | Up to 13 sections stand in one scroll (more than 2,000 px on a phone) with no way to jump, and GSTIN, state code and price tier, often "Not recorded", take the top. |
| C3 | medium | `components/customers/account-screen.tsx:336` and `:600` | There is no "New lead" for a customer who comes back and no way to add a second contact here, so people enter the customer again and make a duplicate. |
| C4 | medium | `components/customers/customers-screen.tsx:96` | A search of one or two letters shows every customer as if they matched (seen with "zz"). |
| C5 | medium | `components/customers/account-screen.tsx:171` | "All customers" looks like an action, and it is the only way back even for a person who came from Leads. |
| C6 | medium | `customers/customers-list`, `leads/leads-list` | The customers list hides the phone number that the leads list shows in full to the same person. |
| C7 | medium | `components/customers/account-screen.tsx:635` | The button that removes a tag is 20 px, under the 24 px of WCAG 2.5.8, and hard to hit on a phone; it removes at once. |
| C8 | low | `components/customers/customer-dialogs.tsx:782` | With no tags made, a tele-caller's "Add a tag" dialog offers nothing to choose and still an "Add" button. |
| C9 | low | `customers/customer-account`; `components/customers/account-screen.tsx:834` | Empty sections are drawn in two ways, a plain sentence or a large dashed box, and Contacts with none is blank with no words. |
| C10 | low | `components/customers/account-screen.tsx:447` | A site's place is shown as two long numbers and is not a link to a map. |
| C11 | low | `components/documents/flow-choice.tsx:37` | The choice "Standard installation" looks like the section's main button. |

### Duplicates
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| D1 | high | `components/duplicates/merge-dialog.tsx:56` (seen on the slot) | "Which one to keep" shows only the name, so two customers of one name are two identical choices, and the person cannot tell which record they keep; a customer merge can be undone, from the kept customer's page. |
| D2 | medium | `components/duplicates/duplicate-card.tsx:112` (seen on the slot) | The card shows name, last digits, village and company, which are the same by nature in a duplicate, and not when each was added, by whom, or what hangs on it. |
| D3 | medium | `components/duplicates/duplicate-card.tsx:129` | "Not the same" closes the pair for good at one press, with no question and no undo. |
| D4 | medium | `apps/web/src/nav.ts:175`; `duplicates/duplicates` | A page that is often empty (a guess) holds a menu entry with no count, so a person must open it to learn there is nothing to do. |
| D5 | low | `components/duplicates/duplicates-screen.tsx:82` | The chosen filter has the accent colour and competes with "Merge". |

### Lead converters
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| R1 | medium | [light](pictures/leads-converters-light.png); `apps/web/src/nav.ts:225` | A rarely changed setting stands in the daily menu between Targets and New lead. |
| R2 | medium | [light](pictures/leads-converters-light.png) | Everybody in the company is listed, most with "No", so the few who do take leads are hard to pick out. |
| R3 | medium | [light](pictures/leads-converters-light.png) | "Most open leads" is the limit but reads as a count, and how many each person holds today is not shown, so nobody can judge the limit or whom to give the leads to. |
| R4 | low | `apps/web/messages/en.json:2120` and `:8101` | The same things have other names here: "Hindi and English mixed" for "Hinglish", "Home rooftop solar" for "Residential Rooftop", "Business lines" for "Line of business". |
| R5 | low | [phone](pictures/leads-converters-phone.png) | On a phone each person takes a third of the screen to say "All" and "No limit". |

### Seen here, owned by `shell`
| No. | Severity | Shown by | What a person would struggle with |
|---|---|---|---|
| S1 | medium | [phone](pictures/leads-converters-phone.png) | On a phone the search icon lies over the company switcher's arrow. |

## 4. The actions
Roles: E Executive, G GM, T Sales Team Lead, C tele-caller (CC), L Lead Converter (LC), S Store Manager, I Inventory Manager, P Project Manager, F Field Engineer, A Accounts. HR sees nothing of the area. From `packages/db/seeds/role-permissions.ts`; the record's own state can hide an action further.

| Screen | Action | Where it sits, variant | Roles |
|---|---|---|---|
| Leads list | List, Board | Top right, secondary and ghost | E G T C L S P A |
| | Add lead | Top right, primary; again in the empty state | E G T C L S |
| | Views, Columns | A second row on the right, secondary | E G T C L S P A |
| | Open customer; call the number; why this score | In the row, links and a disclosure | E G T C L S P A |
| Leads board | Company, Line of business, Show | A row above the board | E G T C L S P A |
| | Lead details | Card's menu | E G T C L S P A |
| | Move to, Follow up later, Reopen, Mark as won, Mark as lost | Card's menu; moving also by dragging | E G T C L S |
| | Assign to someone | Card's menu | E G T |
| New lead | Save lead, Cancel | Foot of the form, primary and secondary | E G T C L S |
| Walk-in | Save walk-in | Foot of the form, primary | E G T C L S |
| Calling | My queue, My team, Open queue | Top right, secondary and ghost; in the row, secondary | E G T |
| | Next lead, Open customer | Lead's header, ghost and link | E G T C L S |
| | Show number | Under the header, secondary | E G T C L S |
| | Call from the screen | In the call plan, once a line is set up | E G T C L S |
| | The outcomes | Panel under the call plan, secondary; a suggested one primary | E G T C L S |
| | Ask for a brief; Approve, Reject, Dismiss | Co-pilot panel; secondary, Approve primary | E G T C L S |
| | Refresh | Queue's header, ghost | E G T C L S |
| Converting | My leads, My team, Open | As Calling | E G T |
| | A next step; a lead | Left column, ghost rows | E G T C L S (C has no menu entry) |
| | The outcomes, Work out size, Change details | In the tabs; Work out size primary | E G T C L S |
| | Make a quote, Open quote | Quote tab | E G T L S |
| Messages | Take over chat, give it back | Thread's header, secondary | E G T C L S |
| | Send; Send, Edit, Discard for a draft | Beside the reply box; in the draft | E G T C L S |
| Customers | Search, Show all | On the search box, primary and secondary | all ten |
| | Views, Columns | A second row on the right, secondary | all ten |
| Customer page | All customers | Top right, secondary | all ten |
| | Raise a warranty claim | Top right, secondary | E I |
| | Set price tier | Top right, secondary | E |
| | Edit details | Top right, primary | E G T C L S P |
| | Edit contact, Add site, Edit site, Record consent, Withdraw | In each section, secondary; Withdraw under its row on the left | E G T C L S P |
| | Upload a document | Documents, secondary | E G L S P F A |
| | Add tag, Size this lead | Under each lead, ghost | E G T C L S |
| | Make a quote | Under each lead, ghost | E G T L S |
| | Lead details | Under each lead, ghost | E G T C L S P A |
| | New dealer order | Orders, secondary, for a dealer | E G T L S |
| | Add task, Mark done, change the time, cancel; Add note | Tasks and History | E G T C L S |
| | Merge, Not the same, undo a merge | Possible duplicates, near the top | E G T |
| Duplicates | All, Customers, Leads | Under the title, the chosen one primary | E G T |
| | Merge, Not the same | Foot of the card, primary and secondary | E G T |
| Lead converters | Company | Under the title | E G T, with more than one company |
| | Edit, Move all leads | Every row, ghost | E G T |

## 5. What each role comes here to do
Menu entries of this area, of all the role's entries: E 9 of 74, G 9 of 48, T 9 of 28, C 6 of 18, L 7 of 21, S 7 of 28, I 1 of 23, P 2 of 32, F 1 of 12, A 2 of 38, HR 0 of 16. No use was measured: **every order below is a guess** from the permissions, blueprint §8.1 and §8.2, and the requirement named.

| Role | Most frequent first | Evidence |
|---|---|---|
| Tele-caller | 1 call the next lead and record the outcome; 2 answer waiting chats; 3 take an incoming call and find or add the customer; 4 look a customer up | `calls.dial`, `calls.log`, `messaging.send` own; TEL-01, TEL-05, WA-04, CRM-01 |
| Lead Converter | 1 do the next step on their leads (call back, size, quote); 2 answer chats; 3 open a customer for documents, tasks and history; 4 move a lead on | `sales.quote.create`, `crm.lead.write` own; TEL-03, CRM-05, CRM-07 |
| Sales Team Lead | 1 see who is behind and which leads wait; 2 hand leads out or over; 3 open one person's queue; 4 clear duplicates; 5 set who takes leads | `crm.lead.assign`, `crm.lead.merge` team; TEL-02, CRM-03. The first two are the ones L1 and L2 break |
| Store Manager | 1 enter a walk-in in under 30 seconds; 2 find a customer; 3 make a quote or an order | `crm.lead.write` own; CRM-01. Walk-in is far down their menu |
| GM | 1 see where leads stand by stage and person; 2 hand over; 3 look a customer up | `crm.lead.read` entity; CRM-05 |
| Executive | 1 look a customer up; 2 see the leads of all companies; 3 set a price tier | `pricing.write`; CRM-07 |
| Accounts | 1 look a customer up; 2 see where a lead came from | `crm.account.read`, `crm.lead.read` entity |
| Project Manager | 1 look a customer and site up; 2 add documents | `crm.account.write`, `documents.write` entity; CRM-07 |
| Field Engineer | 1 find the customer of a visit; 2 add a document | `crm.account.read`, `documents.write` own |
| Inventory Manager | 1 find a customer; 2 raise a warranty claim | `crm.account.read`, `inventory.warranty.write` |

## 6. Not seen, and why
- **The loading skeletons and most failures:** read in code; a local page loads too fast for a picture, and no fault was forced. The failures seen are an empty form and an outcome outside calling hours.
- **Calling inside calling hours on the slot:** the session ran after 9 PM, so K1 and K3 (what follows a saved outcome) are read in code, not seen; so is M1, since no reply was sent.
- **A live call and an incoming call:** no telephone line exists locally; the committed pictures of the call bar and the incoming-call card were used.
- **The GM's own view:** taken from the permissions, not signed in. The Project Manager, Field Engineer and Inventory Manager likewise.
- **A very long list, a real phone, a screen reader, 200 % zoom:** not tried. Phone pictures are a 400 px browser window.
- **The current text of the web interface guidelines:** the skill `web-design-guidelines` was loaded, but it reads its rules from a site this session may not reach; the design system and WCAG 2.2 AA were used instead.
- **Left to other areas:** the assistants' reports, document requirements, stock reservations and lead sources, whose pictures touch this area.

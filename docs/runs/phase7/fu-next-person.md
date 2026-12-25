# fu-next-person: whoever comes next hears of it

**Branch:** `fix/fu-next-person`, from `join/two`. **Tier A** (events, notices and what they may say to whom), two reviews. **Model:** Opus 5.6 at high.

## Why
Seat 1 walked the joined product from end to end ([joined-walk](joined-walk.md)): nearly all that is still open lies between two areas, and most of that is one thing. Somebody finishes their part, and the one whose turn it is is told nowhere: W7, W9, W13, W14, W24, W32, W35, W37, W43, W45.

## The early check, before any code (`report: fu-next-person early check`, then wait for the lead)
One table of every handover in the product, story by story: what happened; whose turn it is now (by role and by who is really on it, never "everybody with the right"); what they need to know; where it stands (**Home and the list it leads to, always; the bell only for what cannot wait for the next look at Home; push only for what cannot wait an hour**); what makes it go away (the act itself, not a click); what the notice may say to whom (no price to a store, no name to who may not open the customer); how many a day that is for the busiest person. What is told today stands in it too, so that nothing is told twice. At least:
- an order confirmed whose goods are not there; goods that arrived for a waiting order; a purchase order to approve, approved, late;
- a lead sized without a quote, a quote made and not sent, an order made from a signed quote and not confirmed; a hold released: to who made the order;
- papers for the electricity company to answer, answered; a check to sign off; a survey that found other figures than the quote was made on: to who sold it;
- an order cancelled, a dispatch that left and arrived: to who sold it, on their own page of the order and the customer's history;
- leave and claims asked for, decided; a payment taken out of Tally from an order that counted on it.
Say which already exist on the branches still to join (`feat/vs-home-work`, `feat/vs-stock`, `feat/vs-sales`, `feat/vs-visits`, `fix/fu-told-whatsapp`), read there, so that each is built once.

## Then
The events exist for most of it (`packages/contracts/src/events/catalogue.ts`); a new notice kind goes the way of AGENTS §6 (both checks hold every kind there is). One notice for one thing: ten lines of one order are one. Quiet hours and the settings of notices hold for all.

## Done when
- Each row has its test: the event, the one person, the words by role, that it goes away, that nobody else is told, that it comes once when the event comes twice.
- The stories 1, 2, 4 and 5 walked again by what people are told alone.
- No page limit is raised.

## Report

## Review

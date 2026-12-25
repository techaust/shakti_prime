# joined-walk: the whole product, walked from end to end

**Branch:** `review/joined-walk`, from `join/two` (what is on `main` or merges next: Home, Money, My work, prices, projects, a person who leaves, the settings of work and people, purchasing). Take in `origin/join/two` again whenever a new area stands there; stock, returns, visits, sales, customers, leads, the assistants and insight follow within days. **Reviewer:** a seat, Opus 5.6 at high. **Nothing is built here:** findings, and nothing else, go into this file.

## Why
Each area was reviewed by itself, twice. Nobody has yet walked through all of them as the people of the group will: the caller who hands over, the Store Manager who waits for the vendor, Accounts who wait for both. What breaks now breaks between two areas: a link into a page that moved, a word that is called one thing here and another there, a state one page calls done and the next calls waiting, a notice that leads nowhere, a figure that differs from the list behind it.

## The stories, each from its beginning to its end, on a production build with the seed and the demo data
1. **A farmer's pump:** an enquiry from a form, the call, the lead, sizing, the quote, the acceptance, the order, the credit or the loan, stock that is short, the purchase, its arrival, the dispatch, the survey, the installation, the check, the handover, the payments, the warranty.
2. **A rooftop:** the same, with the papers from the customer, the electricity company, its answer, the subsidy.
3. **A dealer:** the order over the limit, the hold, the dues entered, the release, the dispatch in parts, a return, the credit.
4. **A job that goes wrong:** the customer cancels after the visit is confirmed and the goods are reserved; two people on it at once.
5. **A person's month:** joins, works in two companies, asks for leave, spends and claims, moves to another role, leaves; what they had in hand goes on.
6. **A month's end:** the claims paid, the salary sheet, the stock value, Tally's daily check, the reports, the figures on every Home against each other.
7. **The first morning:** an empty company, nothing set up; does each page say what comes first and who does it?

Each as the roles who really do it, at 1280 and 400 px, light and dark once, the story's sharpest moments with no signal and with twice the text.

## What to write down
A table, the worst first: severity, the two areas, the page, what a person sees and what they should, how it was seen, the smallest mend, whose slice. Then, for each story, one line per step: how many presses, where one had to think. Then every word that has two names, and every link that leads to a page the person cannot open. Commit `review: joined-walk, story <n>` after each story, so that the mends can begin.

## Findings

**How it was walked.** Seat 1, lane 1131, Opus 5.6 at high, 25-12-2026. `join/two` as of `ca18c0058`. The seed, then the demo data (`scripts/demo-data.ts load --assign`), on a database of its own; the first Executive and the demo people signed in through the sign-in page. `pnpm build` fails on this commit (finding 1), so the server runs the same source built with `next build --experimental-build-mode compile`, then `generate`, which leave out the type check and nothing else.

| No. | Severity | Areas | Page | What a person sees, and should | How it was seen | The smallest mend | Whose |
|---|---|---|---|---|---|---|---|
| 1 | critical | the join itself: purchasing and Home; settings | none: the build | `pnpm build` stops at the type check, so nothing can be released. `packages/domain/src/queries/home/goods.ts:280` hands `approvalHolds()` an order without `vendorActive`, and `packages/domain/src/commands/crm/referrals.ts:14` imports `lt`, which nothing uses | `pnpm build` on `ca18c0058`; `origin/join/two` at `63d02f57e` holds the same two files | Read the vendor's `is_active` in Home's query and send it; take `lt` out | `join/two` (purchasing gave the order `vendorActive`, Home did not follow) |

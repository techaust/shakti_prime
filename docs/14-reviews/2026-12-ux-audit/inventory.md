# Inventory: the screens as they are

Draft in progress. The 102 repository pictures of the area are opened; the app is built, seeded and running for the missing ones. Findings so far, to be ordered:

- Dispatch and Returns show 50 rows, newest first, and no way to more (`dispatch/page.tsx:52`, `returns/page.tsx:58`).
- A dispatch delivered yesterday or cancelled is in no list of Dispatch, and no search finds it.
- Phone: the Dispatch, dispatch sheet, Returns, return sheet and Leftover stock tables are cut at the right edge.
- A count not started cannot be cancelled from any link; posting a count has no confirmation.
- Eight or nine menu entries in one flat list, five with the same icon.
- The main action sits in a different place on almost every screen.
- Company, status and filters are each built in three ways.
- Order, dispatch, receipt and serial numbers on the dispatch and return sheets are not links.

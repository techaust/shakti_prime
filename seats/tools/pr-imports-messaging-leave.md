Three slices, each built, reviewed, corrected and prepared by itself, tested here together: **imports**, **messaging** and **leave**.

## Imports (fu-imports-truth)
- The counts say how many records are really new, for every kind of file, also after an undo.
- A vendor with no GSTIN whose name is on the list already is shown before a second one is added.
- Rows downloaded to be corrected can be sent back, a number with +91 among them; opening stock and vendors can be undone and sent again.

## Messaging (fu-messaging-controls)
- A Low quality rating holds marketing messages, and a held quotation tells its sender; only Meta's better rating ends the hold.
- Whoever reads a chat may play its voice notes; each listen is recorded, and a note goes after 12 months. A customer's video is not kept: the chat says that one came.
- Calling can be turned off for a company; a sales number can come back.

## Leave (fu-hr-leave)
- HR can ask for leave for someone else.
- Approved leave stands on the visit board by itself, on the right days, and a scheduler cannot remove it.

Migrations `0429` (imports), `0430` to `0432` (messaging), `0433` and `0434` (leave).

## Checks
Each slice: a review by another seat, every serious finding fixed, the whole security suite on a fresh database and every journey in the three projects. Joined on top of #463 with these clashes mended: table rows of DATABASE, the lists of button names and of definers, and one picture. CI tests the three together.

## Not verified
- A real WhatsApp voice note, and the imports' files in Excel itself.
- The people who book visits still see everyone's leave dates; fu-leave-cancel narrows that, as the owner decided on 23-12-2026.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

The sales assistants and the screens around them tell the truth.

- Converting saves nothing on the lead being left: while the next lead is on its way, the outcomes, Call and the keys do nothing. Each lead's unsaved call is kept.
- A quote keeps the time it was sent (`quotes.sent_at`), so *Quotes to orders* counts the quotes really sent in the period and says how many from before cannot be counted.
- The assistants' filter reads letters that only look Latin (with strokes and hooks, in circles and squares), so a refused word is not passed in disguise.
- Two migrations, `0422_fu_quote_sent_at` and `0423_fu_quote_sent_at_guard`.

## Checks
Reviewed by another seat, all seven findings fixed, each seen to fail without its fix. The security suite on an empty database (db 3,561, domain 2,748, web 779), every journey in the three projects, one picture changed in each. The queue (#454) was taken in afterwards with no clash but the migrations' numbers; CI tests them together.

## Not verified
- The Calling screen still has the fault that Converting had; fu-calling-lead mends it.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

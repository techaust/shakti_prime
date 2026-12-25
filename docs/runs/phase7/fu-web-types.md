# fu-web-types: the types of the web app are checked again in the memory CI has

**Branch:** `fix/fu-web-types`, from `join/two`. **Tier C.** The lead reads it. **Model:** Opus 5.6 at high. **Urgent:** every join waits for it.

Since `feat/vs-sales` came into `join/two` (`241cf5805`; the round before, `48dc4ad91`, passed in 2 min 38 s) `web`'s typecheck on GitHub ends after two minutes at 4 GB, "JavaScript heap out of memory" (run 51798536252). No error of a type is known, because none is reached.

1. **Measure before you change anything:** `tsc --noEmit --extendedDiagnostics` with a heap large enough to end (`NODE_OPTIONS=--max-old-space-size=12000` if the VM has it), at `48dc4ad91` and at `join/two`; then `--generateTrace` and look for the few expressions that cost the most instantiations. The usual cause here is a translator: one of a part of the catalogue given where one of the whole is asked for, or a key made of a template over a wide union (`t(\`…${kind}.${x}\`)`). `feat/vs-shell-panels` found one such line in `shadow-review-sheet.tsx`: without its annotation the check went from never ending to 1 min 40 s.
2. **Mend the cause, not the limit:** no heap is raised in CI, no `any`, no `@ts-expect-error`, no file left out. A wide key gets a narrower type or a table; a translator is taken by the part it uses.
3. Then every error of a type that comes to light, in `web` and its journeys (`apps/web/e2e`): mend what is a slip of the joins; name what is not.
4. Say in the report what the check takes now, in time and memory, beside `48dc4ad91`, and what would keep it from growing back (a line of `docs/09-testing.md` is enough).

**Push each mend as soon as it stands,** as a commit of its own: the lead takes it at once. `report: fu-web-types done`.

## Report

### 25-12-2026, 20:54, the lead: the types pass again; one thing more of the same kind

Your two commits are in `join/two`, and GitHub's typecheck passes at `90c80fe3e`. Thank you, seat 19: the cause and not the limit.
**5. Three pages stand over their weight there:** `/inbox` 193.1 of 193, `/admin/privacy/[id]` 189.8 of 189, `/targets` 189.6 of 189. No limit is raised. Find what each loads at first that it only needs after a press, or what a small import drags in (the formats, the commas' words, the kit as a whole), and mend it where it helps every page. `feat/vs-shell-panels` comes in soon and changes the frame: measure again on `join/two` when it is there. The same word at the end of the report, and SC1 to SC7 (lane 1203) after it.

## Review

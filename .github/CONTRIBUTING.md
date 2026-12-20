# Contributing

This repository is Shakti Prime BOS, the business system of the Shakti group, built and maintained by TecHaust Technologies. It is public so the code can be read, but it isn't an open-source project.

- **Pull requests from outside TecHaust aren't accepted.** They are closed without review: this is one group's own system, and it doesn't take outside changes.
- **Found a security problem?** Report it privately, as [SECURITY.md](SECURITY.md) explains.
- **Anything else?** See [SUPPORT.md](SUPPORT.md).

The rest of this guide is how the maintainer, and the AI assistants who build with them, make changes. The complete working rules are in [CLAUDE.md](../CLAUDE.md) and [AGENTS.md](../AGENTS.md).

## How a change is made

1. **Branch** from `main`, named for the work: `feat/…`, `fix/…`, `docs/…` or `chore/…`. Never stack branches: the next one starts from `main` after the last merged.
2. **Build** a vertical slice from its run file (`docs/runs/phase<N>/<slug>.md`): contract, command, tests, server action or route, screen, journey. Requirements have IDs in [docs/02-prd.md](../docs/02-prd.md); name the ones you implement.
3. **Check** locally:

   ```bash
   pnpm lint            # ESLint, warnings fail
   pnpm typecheck       # every workspace
   pnpm test            # unit tests
   pnpm test:security   # the security suite on the local Postgres
   pnpm build           # with no .env
   ```

4. **Open a pull request** using the template, with its definition of done ([AGENTS.md §10](../AGENTS.md#10-definition-of-done)). Every slice is reviewed before it merges.
5. **CI must pass.** `main` is protected: the required checks must be green, and nothing is force-pushed or deleted. A green pull request merges itself; the `hold` label stops it, and a change to the checks waits for the owner's `checks-ok`.
6. **Production** is deployed only by a release the owner starts and approves.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), with the slice or area as the scope:

```text
feat(crm): the lead board by stage
fix(release): read the PowerShell scripts with LF line breaks
docs: the documents for stack A
```

Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `perf`, `build` and `ci`.

## Rules every change follows

- **Nothing secret or personal is committed.** The repository is public: no keys, tokens, customer data or personal data, and people are named by role only. Secret names go in `.env.example` only. CI scans the full history with gitleaks.
- **Data changes only through domain commands**, and every business table has row-level security that fails closed ([AGENTS.md §5 and §6](../AGENTS.md#5-domain-commands)).
- **Money is `numeric(14,2)` rupees**; time is stored in UTC and shown in IST.
- **A migration that has been applied is never edited**; a change is a new migration.
- **Prices come only from the price master**; tax, sizing and credit checks are pure, tested functions, never an AI model's answer.
- **Every word a user reads** is final plain English in `apps/web/messages/en.json`, and `pnpm copy-lint` passes.
- **New packages, plugins or services** need the owner's approval.
- **The record stays current:** a decision gets a row in [docs/11-decisions.md](../docs/11-decisions.md), and every merged pull request an entry in [CHANGELOG.md](../CHANGELOG.md).

## Style

ESLint and Prettier (`pnpm lint`, `pnpm format`); `.editorconfig` sets the basics. TypeScript runs in strict mode. Writing follows India and UK English.

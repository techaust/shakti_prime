# Internal security review: OWASP ASVS 4.0.3, Level 2

> **Summary.** Walked on 30-11-2026 over `main` at `4534c16e` (migrations through 0291), by the code and a local database only; no hosted environment was probed.
> - **Scope:** every route under `apps/web/src/app/api` and the one route under `(bos)`, every server action in `apps/web/src/actions`, the 295 registered commands and the queries of `packages/domain`, the workers, the proxy, the auth module, the field app's API (`/api/v1/auth/mobile/*`, `/api/v1/sync/*`), the Tally connector's routes (`/api/v1/connector/tally/*`) and the voice agent (`apps/voice-agent`).
> - **Result:** no high finding. Five medium and twelve low findings, each with its fix, are in the run file's Report ([sr1-security-review](../runs/phase7/sr1-security-review.md)); this page names them as `SR1-M<n>` and `SR1-L<n>` beside the requirements they fail.
> - **Fixed since:** SR1 part two ([sr1-hardening](../runs/phase7/sr1-hardening.md)) fixes SR1-M2, SR1-L1, SR1-L3, SR1-L8 and SR1-L12, and SR1-L9 on the routes it names; [sr1-sessions-lockout](../runs/phase7/sr1-sessions-lockout.md) fixes SR1-M1, SR1-M3, the reused code's mail and SR1-L9 on the other JSON routes; the rows of those requirements cite the fixes.
> - **Not reviewed here:** the slices of the integration queue, listed under [After the queue](#after-the-queue), which part two walks.

**Contents:** [How it was walked](#how-it-was-walked) · [V1](#v1-architecture-design-and-threat-modelling) · [V2](#v2-authentication) · [V3](#v3-session-management) · [V4](#v4-access-control) · [V5](#v5-validation-sanitization-and-encoding) · [V6](#v6-stored-cryptography) · [V7](#v7-error-handling-and-logging) · [V8](#v8-data-protection) · [V9](#v9-communication) · [V10](#v10-malicious-code) · [V11](#v11-business-logic) · [V12](#v12-files-and-resources) · [V13](#v13-api-and-web-service) · [V14](#v14-configuration) · [SECURITY §9 and §11](#security-9-and-11-the-deferred-items) · [Scans](#dependency-and-secret-scans) · [After the queue](#after-the-queue)

## How it was walked
- **Requirements:** every requirement of ASVS 4.0.3 marked Level 1 or Level 2. Requirements marked Level 3 only, and those the standard lists as deleted, are left out.
- **Verdicts:** *met* (evidence in a file, a test or a document), *partly met* (a fix covers part of the requirement and a named follow-up the rest), *not met* (a finding names the gap) or *n/a* (the feature the requirement governs does not exist in the BOS, with the reason).
- **The database:** migrated and seeded locally, then read for every `public` table's row security (all 147 enabled and forced), every policy (373), every `security definer` function (285) with its execute grants and the checks in its body, and the reach of Supabase's `anon` and `authenticated` roles (no table, and no function outside the extensions' own).
- **The commands:** the registry was listed with each command's permission, narrowest scope, `peopleOnly` and `alsoRequires`; every server action was checked to resolve its caller from the session before any command or query.
- Paths are from the repository root; a line number is given where it helps and may move as `main` moves.

## V1 Architecture, design and threat modelling
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1.1.1 | A secure development lifecycle | met | `AGENTS.md` §2, §10; the slice runbook `docs/runbooks/slice-integration.md`; a review per slice (`.claude/agents/slice-reviewer.md`) |
| 1.1.2 | Threat modelling for each design change | met | `docs/07-security.md` §1; each phase design names its security constraints (`docs/03-roadmap-appendix/`) |
| 1.1.3 | Security constraints in user stories | met | `docs/01-blueprint.md` §7 and the permission catalogue `docs/07-security.md` §3.2 |
| 1.1.4 | Trust boundaries documented and justified | met | `docs/07-security.md` §1, the actors table and the boundary diagram |
| 1.1.5 | High-level architecture and connected services analysed | met | `docs/04-architecture.md`; the appendix spikes (`webhooks.md`, `tally.md`, `voice.md`, `realtime.md`) |
| 1.1.6 | Centralised, simple, vetted security controls | met | `withRequestContext()` (`packages/db/src/context.ts:68`), `runCommand` (`packages/domain/src/command/run-command.ts`), the redaction (`packages/domain/src/ports/redaction.ts`) |
| 1.1.7 | A secure coding checklist for developers | met | `AGENTS.md` §9 and §11; `CLAUDE.md`, Architectural rules |
| 1.2.1 | Unique low-privilege accounts for components | met | the login roles `app_user`, `app_reader`, `auth_service`, `outbox_publisher`, `webhook_receiver`, `app_backup` (`ensureRoles()`, `packages/db/src/migrate.ts`); the connector's Windows service account (`docs/07-security.md` §9) |
| 1.2.2 | Communication between components is authenticated | met | QStash signatures (`apps/web/src/workers/qstash.ts:427`), the connector's HMAC (`apps/web/src/integrations/tally/signature.ts`), the voice token (`apps/web/src/auth/voice-principal.ts`), a password per database role |
| 1.2.3 | One vetted authentication mechanism | met | Better Auth for the website and the field app (`apps/web/src/auth/create-auth.ts`, `mobile-sign-in.ts`) |
| 1.2.4 | Every authentication path is as strong | met | the field app's sign-in runs the same password, lock and second factor, with per-address and per-account caps in place of the bot check (`apps/web/src/auth/mobile-routes.ts:66`) |
| 1.4.1 | Access control enforced at trusted points | met | the command guard and row security (`docs/07-security.md` §3, §4) |
| 1.4.4 | One vetted access control mechanism | met | permission keys with scopes, checked by the runner and by `app.has_perm()` in every policy |
| 1.4.5 | Feature or attribute based access control | met | `module.resource.action` with `own`, `team`, `entity`, `all` (`docs/07-security.md` §3.1) |
| 1.5.1 | Input and output requirements documented | met | `packages/contracts/src`; `docs/06-api.md` |
| 1.5.2 | No serialisation with untrusted clients | met | JSON parsed by Zod only; no native object deserialisation anywhere |
| 1.5.3 | Validation on the trusted service layer | met | the runner parses every input with its contract before the guard (`run-command.ts`) |
| 1.5.4 | Output encoding near its interpreter | met | React escaping; Drizzle parameters (`sql.raw` only with constants: `queries/keyset-sort.ts:97`, `queries/agents/copilot.ts:390`) |
| 1.6.1 | A key management policy | met | `docs/07-security.md` §10; `docs/runbooks/deploy.md` §5 |
| 1.6.2 | Key material protected by its consumers | met | field encryption under AWS KMS (`apps/web/src/crypto/kms-cipher.ts`); the connectors' keys sealed in the database (`openConnectorKeys`) |
| 1.6.3 | Keys and passwords replaceable | met | `BETTER_AUTH_SECRETS` versions, `BOS_JWT_NEXT_KEY`, the connector's key rotation (`tally.connector.rotate`), `--rotate-passwords` |
| 1.6.4 | Symmetric keys treated as secrets | met | environment values only; gitleaks in CI (`.github/workflows/ci.yml:191`) |
| 1.7.1 | One logging format | met | structured JSON through `packages/domain/src/ports/logger.ts` |
| 1.7.2 | Logs sent securely to a remote system | met | Amplify's runtime log in CloudWatch and Sentry over TLS (`apps/web/src/observability`) |
| 1.8.1 | Sensitive data identified and classified | met | `docs/07-security.md` §1 Assets; the restricted tables (`AGENTS.md` §6) |
| 1.8.2 | Protection levels with requirements | met | the two cost permissions; masking (`docs/07-security.md` §5); the knowledge sensitivities |
| 1.9.1 | Encrypted communication between components | met | TLS to Supabase with its CA (`DATABASE_CA_CERT`), https to every vendor |
| 1.9.2 | Components verify each other | met | certificate checks on every outbound connection; signature checks on every inbound one |
| 1.10.1 | Source control with traceable changes | met | git, the pull-request template, the ruleset on `main` (`AGENTS.md` §8) |
| 1.11.1 | Components defined by business function | met | `docs/01-blueprint.md` §5; `AGENTS.md` §3 |
| 1.11.2 | High-value flows share no unsynchronised state | met | one transaction per command, row locks in the definers (`for update`), idempotency keys |
| 1.12.2 | Uploads served as a download or from another origin | met | files live in a private S3 bucket and reach a browser only on a signed address of the bucket's own origin (ADR 0019) |
| 1.14.1 | Components of different trust segregated | met | the webhook receiver's own role and definer (`app.webhook_receive()`); the workers' platform-only permissions (ADR 0020) |
| 1.14.2 | Signed binaries and verified deployment | met | the connector's provenance-checked releases; the field app signed through EAS; production deploys only from `release.yml` |
| 1.14.3 | The pipeline warns of vulnerable components | met | Dependabot and `pnpm audit --audit-level=moderate` (`ci.yml:202`) |
| 1.14.4 | The pipeline builds and verifies deployment | met | `ci.yml`, `release.yml`, `migrate.yml` |
| 1.14.5 | Deployments isolated at the network level | not met | SR1-M4: no Supabase network restriction on any environment (`docs/07-security.md` §9, a target before production) |
| 1.14.6 | No unsupported client-side technology | met | no plug-ins, Flash or Java applets; React 19 |

## V2 Authentication
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 2.1.1 | Passwords of at least 12 characters | met | `PASSWORD_MIN_LENGTH = 12` (`packages/contracts/src/auth/enums.ts:29`); `create-auth.ts:430` |
| 2.1.2 | 64 characters allowed, over 128 refused | met | `PASSWORD_MAX_LENGTH = 128` (`enums.ts:30`) |
| 2.1.3 | No truncation | met | Argon2id over the whole value (`create-auth.ts:38`) |
| 2.1.4 | Any printable Unicode allowed | met | no character rule in the password contract |
| 2.1.5 | People can change their password | met | `ChangePasswordForm` on Settings › Profile |
| 2.1.6 | A change needs the current password | met | Better Auth's `changePassword` (`apps/web/src/actions/auth.ts:250`) |
| 2.1.7 | Breached passwords refused | met | the `haveIBeenPwned()` plugin (`create-auth.ts:730`) |
| 2.1.8 | A password strength meter | met | SR1 part two (SR1-L3): a strength line under each new-password box, the characters typed against the minimum and the breach check on save (`PasswordInput`, `packages/ui/src/password-input.tsx`), on set-password and change password (`apps/web/e2e/sign-ins.spec.ts`) |
| 2.1.9 | No composition rules | met | length and the breach check only |
| 2.1.10 | No periodic rotation | met | none is asked |
| 2.1.11 | Paste and password managers allowed | met | `autoComplete="new-password"` and `current-password`, no paste block |
| 2.1.12 | The typed password can be shown | met | SR1 part two (SR1-L3): the Show password toggle of `PasswordInput` on every password box (sign-in, set-password, change password, the sign-out dialog; `apps/web/e2e/sign-ins.spec.ts`) |
| 2.2.1 | Anti-automation; at most 100 failures an hour on one account | met | SR1-M3: besides the per-address lock, `SIGN_IN_ACCOUNT_CAP` (`packages/domain/src/auth/lockout.ts`) refuses an account after 50 failures in the hour from its first try, on the website and the field app, before the password is checked and however the tries arrive (each takes its place first) (`lockout.test.ts`, `apps/web/tests/auth.test.ts`, `mobile-auth.test.ts`) |
| 2.2.2 | Weak authenticators only as a second step | met | email carries only set-password links; the second factor is an authenticator app |
| 2.2.3 | Notices after changes to authentication details | met | SR1 part two (SR1-M2): a mail after a password is changed or reset, an authenticator app is set up or new backup codes are made, sent once the change is stored (`notifyAccountChange()`, `apps/web/src/auth/create-auth.ts`; `mail.*` in `apps/web/messages/en.json`; `apps/web/tests/auth.test.ts`) |
| 2.3.1 | First secrets random, at least 6 characters, expiring | met | invitation links stored hashed, 24 hours (`create-auth.ts:42`) |
| 2.3.2 | Security keys (FIDO, U2F) supported | not met | SR1-L5: an authenticator app only |
| 2.3.3 | Renewal notices for time-bound authenticators | n/a | no authenticator expires |
| 2.4.1 | Passwords hashed with an approved salted function | met | Argon2id, m = 64 MiB, t = 3, p = 1 (`create-auth.ts:38`) |
| 2.4.2 | A salt of at least 32 bits per credential | met | `@node-rs/argon2`'s random 16-byte salt |
| 2.4.3 | PBKDF2 iterations | n/a | PBKDF2 is not used |
| 2.4.4 | bcrypt work factor | n/a | bcrypt is not used |
| 2.4.5 | A further derivation with a secret salt | not met | SR1-L6: no pepper |
| 2.5.1 | No recovery secret sent in clear | met | a single-use link, stored hashed (`create-auth.ts`, `sendResetPassword`) |
| 2.5.2 | No hints or knowledge questions | met | none exist |
| 2.5.3 | Recovery reveals no password | met | the link sets a new one |
| 2.5.4 | No shared or default accounts | met | the first Executive is invited (`invite-executive`); seeds make no sign-in |
| 2.5.5 | A notice when a factor is changed | met | SR1 part two (SR1-M2): the mails for an authenticator app set up and new backup codes (`notifyAccountChange()`); the Executive's authenticator reset mails `mail.twoFactorReset` |
| 2.5.6 | Recovery through a secure mechanism | met | a one-hour link; the second factor is still asked at the next sign-in |
| 2.5.7 | Identity proofing when factors are lost | met | `admin.user.two_factor.reset` after a phone or in-person check (`docs/07-security.md` §2) |
| 2.6.1 | Lookup secrets used once | met | Better Auth's backup codes (`apps/web/src/auth/backup-codes.ts`) |
| 2.6.2 | Lookup secrets random enough | met | generated by Better Auth from a CSPRNG |
| 2.6.3 | Lookup secrets resist offline attack | met | stored encrypted under `BETTER_AUTH_SECRET` (the two-factor plugin's default, `storeBackupCodes: "encrypted"`) |
| 2.7.1 to 2.7.6 | Out-of-band authenticators | n/a | no SMS, push or email second factor exists |
| 2.8.1 | One-time codes have a set life | met | TOTP, 30-second steps |
| 2.8.2 | Their keys protected | met | the TOTP secrets stored encrypted (`docs/07-security.md` §10) |
| 2.8.3 | Approved algorithms | met | RFC 6238 through Better Auth's `twoFactor` plugin |
| 2.8.4 | A code used once | met | `refuseReusedCode` (`create-auth.ts:285`) |
| 2.8.5 | A reused code logged and the holder told | met | a reused code is refused as a wrong one, audited `auth.two_factor.verify` `CODE_REUSED`, and mailed to its owner when its first use verified, at most once an hour (`refuseReusedCode` in `apps/web/src/auth/create-auth.ts`, `mail.authenticatorCodeReused`; `apps/web/tests/auth.test.ts`, `mobile-auth.test.ts`) |
| 2.8.6 | A lost generator can be revoked | met | the Executive's reset removes the app and signs the person out everywhere |
| 2.9.1 to 2.9.3 | Cryptographic authenticators | n/a | none are used |
| 2.10.1 | Service secrets not unchanging | met | each role's password is rotated by the procedure of `docs/runbooks/deploy.md` §5, every 6 months (`docs/07-security.md` §10) |
| 2.10.2 | No default service credentials | met | every role's password is set from the environment (`requireEnv()`, `packages/db/src/env.ts`) |
| 2.10.3 | Service passwords stored protected | met | AWS Secrets Manager, read by the environment's execution role (ADR 0023), and the GitHub environment `production` |
| 2.10.4 | No secret in source | met | gitleaks over the history in CI ([Scans](#dependency-and-secret-scans)) |

## V3 Session management
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 3.1.1 | No session token in an address | met | a cookie on the website, a bearer header in the field app |
| 3.2.1 | A new token at sign-in | met | Better Auth makes the session after the second factor (`docs/07-security.md` §2) |
| 3.2.2 | At least 64 bits of entropy | met | Better Auth's random session tokens; 256-bit refresh tokens (`apps/web/src/auth/mobile-tokens.ts`) |
| 3.2.3 | Tokens kept in protected cookies | met | `create-auth.ts:512` to `:523` |
| 3.2.4 | Approved algorithms for tokens | met | ES256 for the field app and Realtime; HMAC-SHA256 for the refresh family |
| 3.3.1 | Sign-out and expiry end the session | met | `refuseRevokedSession` on every auth route (`create-auth.ts:241`); `apps/web/tests/auth.test.ts` |
| 3.3.2 | Re-authentication after 12 hours, or 30 minutes idle | met | SR1-M1: a website session ends 12 hours after its sign-in (`SESSION_ABSOLUTE_SECONDS`), a changed password included, idle 12 hours; a field app phone of a person with an authenticator app asks for the code again 12 hours after the last (`SECOND_FACTOR_AGAIN_SECONDS`, `mobile_devices.second_factor_at`); a phone of a person with no app keeps its 30-day refresh, which the code cannot strengthen (`apps/web/tests/auth.test.ts`, `mobile-auth.test.ts`) |
| 3.3.3 | Other sessions can be ended on a password change | met | `revokeOtherSessions` (`apps/web/src/auth/session-principal.ts:162`) |
| 3.3.4 | People can see and end their own sessions | met | SR1 part two (SR1-L1): Settings › Profile, "Where you are signed in", lists the person's browsers and field app phones and signs one out after the current password, audited (`apps/web/src/components/profile/sign-ins-panel.tsx`, `apps/web/src/actions/sign-ins.ts`, the commands `profile.session.end` and `profile.phone.sign_out`; `apps/web/e2e/sign-ins.spec.ts`) |
| 3.4.1 | `Secure` | met | `create-auth.ts:518` |
| 3.4.2 | `HttpOnly` | met | the same line |
| 3.4.3 | `SameSite` | met | `lax` |
| 3.4.4 | The `__Host-` prefix | met | `__Host-shakti-session` (`apps/web/src/session-gate.ts`) |
| 3.4.5 | A precise path | met | `/`, on the BOS's own host |
| 3.5.1 | People can revoke linked-app tokens | n/a | the BOS grants no third-party app a token |
| 3.5.2 | Session tokens rather than static keys | met | people hold sessions; the static keys are the machines' own (the website forms' ingest keys and the connectors' HMAC keys), each revocable and rotatable |
| 3.5.3 | Stateless tokens signed and checked | met | `verifyMobileAccessToken` checks key, issuer, audience, algorithm and expiry, then the phone's row (`mobile-tokens.ts:73`, `mobile-bearer.ts:146`) |
| 3.7.1 | A full session or re-authentication before sensitive changes | met | a password change asks the current one; setting up an authenticator asks the password; the Executive's admin work needs a session with its second factor |

## V4 Access control
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 4.1.1 | Enforced on a trusted service layer | met | the command guard; row security on every table (`packages/db/tests/security/fail-closed.test.ts`) |
| 4.1.2 | Attributes cannot be changed by the person | met | the principal comes from the session; `app.permissions` is set by `withRequestContext()` alone |
| 4.1.3 | Least privilege | met | `roleMayHold()` and `app.role_may_hold()`; platform-only and agent-only permissions (`docs/07-security.md` §3.1); `app.user_grants()` refuses another person's grants inside a request (SR1 part two, SR1-L8; `packages/db/tests/security/identity-scope.test.ts`) |
| 4.1.5 | Fails securely | met | policies deny when the setting is empty; `fail-closed.test.ts` |
| 4.2.1 | Protection against direct object references | met | row security per company and scope (`role-entity-matrix.test.ts`, `crm-scope.test.ts`); a request scope outside the principal is refused (`context.ts:74`) |
| 4.2.2 | Strong anti-CSRF | met | Next.js checks a server action's origin; `SameSite=Lax`; the cookie routes check the origin (`realtime/handlers.ts:113`, `voice/handlers.ts:164`, `ask/route.ts:107`) or ask for a JSON body (`observability/integration-routes.ts:97`) |
| 4.3.1 | Admin interfaces need a second factor | met | every `admin.*` permission is the Executive's, whose authenticator app is required (`currentPrincipal()` refuses with `totp_required`) |
| 4.3.2 | No directory listing or metadata files | met | Amplify serves the build output only |
| 4.3.3 | Further authorisation for high-value actions | met | approvals are permissions of their own (`procurement.po.approve`, `hr.leave.approve`, `knowledge.playbook.approve`); the purchase order approval limit (U2) |

## V5 Validation, sanitization and encoding
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 5.1.1 | HTTP parameter pollution | met | single values through `URLSearchParams.get` and Zod |
| 5.1.2 | Mass assignment | met | every write names its columns; Zod drops what the contract does not list |
| 5.1.3 | Allow-list validation | met | a contract per command and route (`packages/contracts`) |
| 5.1.4 | Structured data strongly typed | met | Zod schemas with formats (UUIDv7, money, dates) |
| 5.1.5 | Redirects to allowed places only | met | `safeReturnPath()` and `safeReturnAddress()` (`apps/web/src/session-gate.ts`), which judge the address as a browser folds it; Better Auth's origin check on the set-password link |
| 5.2.1 | Untrusted HTML sanitised | met | the BOS accepts no HTML; no `dangerouslySetInnerHTML` in `apps/web/src` or `packages/ui/src` |
| 5.2.2 | Unstructured data sanitised | met | free text is stored as text and rendered escaped |
| 5.2.3 | Mail input sanitised | met | Amazon SES's API with fixed recipients and catalogue text (`apps/web/src/mail`) |
| 5.2.4 | No `eval` or dynamic code | met | none in the source; the production policy has no `unsafe-eval` (`apps/web/src/csp.ts`) |
| 5.2.5 | Template injection | met | print templates are React components in the repository (`apps/web/src/print`) |
| 5.2.6 | Server-side request forgery | met | no route fetches an address a person gives; the PDF renderer refuses every request but `data:` (`apps/web/src/print/renderer.ts:70`) |
| 5.2.7 | SVG content sanitised | met | SVG is not an accepted upload type (`packages/contracts/src/api/files.ts`; `limits.test.ts` refuses it) |
| 5.2.8 | Scriptable template content sanitised | met | no Markdown, CSS or XSL from a person is rendered |
| 5.3.1 | Output encoded for its interpreter | met | React, Drizzle, `URLSearchParams` |
| 5.3.2 | The character set kept | met | UTF-8 throughout |
| 5.3.3 | Context-aware escaping against XSS | met | React; the nonce policy (`proxy.ts`) |
| 5.3.4 | Parameterised queries | met | Drizzle; `postgres` tagged templates; `sql.raw` with constants only |
| 5.3.5 | Encoding where parameters are not possible | met | the cursor's type is a fixed enum (`keyset-sort.ts:97`) |
| 5.3.6 | JSON injection | met | `JSON.parse` with Zod; no `eval` |
| 5.3.7 | LDAP injection | n/a | no LDAP |
| 5.3.8 | OS command injection | met | the one process start is the connector's DPAPI call, a fixed script passed encoded (`apps/tally-connector/src/dpapi.ts:43`) |
| 5.3.9 | Local or remote file inclusion | met | file keys are made by the server |
| 5.3.10 | XPath or XML injection | met | the connector escapes every value it writes into Tally's XML (`apps/tally-connector/src/tally/xml.ts:26`) |
| 5.4.1 to 5.4.3 | Memory safety | n/a | managed runtimes; no native code is built |
| 5.5.1 | Serialised objects integrity-checked | met | signed cursors (`packages/domain/src/sync/cursor.ts`, `syncCursorKey()`) |
| 5.5.2 | XML parsers without external entities | met | the connector's own reader accepts no document type or entity (`xml.ts`) |
| 5.5.3 | No deserialisation of untrusted data | met | JSON only |
| 5.5.4 | JSON parsed safely | met | `JSON.parse` |

## V6 Stored cryptography
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 6.1.1 | Regulated private data encrypted at rest | met | Supabase's encrypted storage; S3 with SSE-KMS (`infra/aws/files.yaml`); sealed fields (`packages/domain/src/privacy/field-cipher.ts`); Aadhaar numbers never stored |
| 6.1.2 | Health data encrypted | n/a | the BOS holds none |
| 6.1.3 | Financial data encrypted | met | as 6.1.1 |
| 6.2.1 | Crypto modules fail securely | met | AES-256-GCM refuses a changed ciphertext (`field-cipher.ts:71`, `:78`) |
| 6.2.2 | Proven algorithms | met | AES-GCM, SHA-256, HMAC-SHA256, ES256, Argon2id |
| 6.2.3 | IVs and modes configured securely | met | a random 12-byte IV per seal |
| 6.2.4 | Algorithms replaceable | met | versioned envelopes (`FieldEnvelope`); versioned cursors and keys |
| 6.2.5 | No insecure modes | met | no ECB, no PKCS#1 v1.5, no MD5 |
| 6.2.6 | Nonces not reused | met | a fresh IV per seal |
| 6.3.1 | Random values from a CSPRNG | met | `node:crypto` (`randomBytes`, `randomUUID`) |
| 6.3.2 | GUIDs from a CSPRNG | met | UUIDv7 with random bits from `node:crypto`; no id is a secret |
| 6.4.1 | A secrets management solution | met | AWS Secrets Manager (ADR 0023), AWS KMS, the GitHub environment `production` |
| 6.4.2 | Key material kept out of the application | not met | SR1-L7: field sealing uses KMS, but the signing secrets (`BETTER_AUTH_SECRET`, `MOBILE_JWT_PRIVATE_KEY`, `BOS_JWT_CURRENT_KEY`, `WHATSAPP_BUTTON_SECRET`) are held in the function's memory |

## V7 Error handling and logging
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 7.1.1 | No credentials or tokens logged | met | the redaction (`packages/domain/src/ports/redaction.ts`, `docs/07-security.md` §8) and its tests |
| 7.1.2 | No other sensitive data logged | met | phones, Aadhaar, bank details and message bodies removed; Better Auth's lines pass `withoutPersonFields` (`apps/web/src/auth/library-log.ts`) |
| 7.1.3 | Security events logged | met | the auth audit events (`apps/web/src/auth/audit-events.ts`); refused commands recorded as `denied` (`packages/domain/src/command/execute.ts`, `recordRefusal`) |
| 7.1.4 | Enough detail for a timeline | met | request id, actor, address, device, time (`audit_logs`) |
| 7.2.1 | Authentication decisions logged | met | `auth.sign_in` and the second-factor events, with outcome; the current password checked before a sign-out, `auth.password.verify` (SR1 part two) |
| 7.2.2 | Access control decisions logged | met | every refused command writes a row (`audit-logs.test.ts`) |
| 7.3.1 | Log injection prevented | met | JSON encoding of every field |
| 7.3.4 | Synchronised time | met | managed UTC clocks of AWS and Supabase; timestamps as `timestamptz` |
| 7.4.1 | A generic message with an id | met | the `errors.*` catalogue and the request id (`apps/web/src/api-failure.ts`) |
| 7.4.2 | Exception handling throughout | met | `DomainError` codes; `toResult()` in every action (`apps/web/src/actions/result.ts`) |
| 7.4.3 | A last-resort handler | met | Next.js error boundaries and Sentry (`apps/web/src/instrumentation.ts`) |

## V8 Data protection
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 8.1.1 | Sensitive data not cached by servers | met | `cache-control: no-store` on every JSON answer; BOS pages are dynamic |
| 8.1.2 | Server-side caches protected and purged | met | the shared store holds ids and grants with short lives (`apps/web/src/auth/principal-cache.ts`) |
| 8.1.3 | Few parameters in requests | met | ids and the fields a command needs |
| 8.1.4 | Abnormal request numbers detected | not met | SR1-L4: caps on sign-in, the field app, ingest, the connector and Realtime only; no per-person view of request volume |
| 8.2.1 | Anti-caching headers | met | as 8.1.1 |
| 8.2.2 | No sensitive data in browser storage | met | none in `localStorage`; one inbound caller's number waits in `sessionStorage` until the new-lead form reads and removes it (`apps/web/src/calls/new-lead-phone.ts:16`) |
| 8.2.3 | Client storage cleared at sign-out | met | the website keeps none; the field app deletes the records pulled from the office at every sign-out, and keeps only the person's own work the office has not seen, a form not saved for 30 days at most; the office can order a lost phone emptied of that too, which the app hears from `/auth/mobile/check`, carries out whole and looks at again before it says so (fu-phone-empty; `docs/07-security.md` §2, Mobile) |
| 8.3.1 | Sensitive data in bodies or headers, not addresses | not met | SR1-L2: the Exotel inbound secret is a path segment (`webhooks/exotel/incoming/[secret]`), and the set-password link carries its token in the address |
| 8.3.2 | People can export or remove their data | not met | SR1-M5: DP1 (in flight) builds the rights requests |
| 8.3.3 | Clear language about collection and consent | not met | SR1-M5: consent is recorded (`crm.consent.*`); the privacy notice with the grievance contact is DP1's |
| 8.3.4 | Sensitive data identified with a policy | met | `docs/07-security.md` §1, §5 |
| 8.3.5 | Access to sensitive data audited | not met | SR1-L10: writes are audited; reads are not, apart from recordings and tokens |
| 8.3.6 | Sensitive memory cleared after use | n/a | a garbage-collected runtime gives no control over memory |
| 8.3.7 | Encrypted data uses approved algorithms | met | as V6 |
| 8.3.8 | Retention classified and applied | met | the retention anonymisation (`crm.retention.run`) and WhatsApp media expiry (`messaging.media.expire`) |

## V9 Communication
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 9.1.1 | TLS everywhere, no fallback | met | HSTS with preload (`apps/web/next.config.ts:13`); `upgrade-insecure-requests`; `BETTER_AUTH_URL` must be https (`productionConfigProblems()`) |
| 9.1.2 | Strong cipher suites | met | CloudFront's managed TLS, with AWS Certificate Manager's certificates |
| 9.1.3 | TLS 1.2 or 1.3 only | met | CloudFront's managed TLS |
| 9.2.1 | Trusted certificates | met | public CAs; Supabase's CA pinned (`DATABASE_CA_CERT`) |
| 9.2.2 | Encrypted connections to every service | met | the database, QStash, Upstash, SES, S3, the AI and telecom vendors over TLS |
| 9.2.3 | External connections authenticated | met | certificate validation by Node's TLS |
| 9.2.4 | Certificate revocation checked | met | AWS Certificate Manager manages the BOS's certificates and their revocation; the pentest's TLS scan of preview confirms it (scope pack §3) |

## V10 Malicious code
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 10.2.1 | No unauthorised phone-home or data collection | met | Sentry's telemetry off (`next.config.ts`); outbound calls only through the provider wrappers (`apps/web/src/integrations`) |
| 10.2.2 | No unneeded access to privacy features | met | `Permissions-Policy` denies location and payment on the website, and gives the camera (serial numbers) and the microphone (Talk to Shakti) to its own pages alone; the field app asks only for what its screens use |
| 10.3.1 | Updates over secure, signed channels | met | the connector's signed self-updates; the field app through EAS |
| 10.3.2 | Integrity protection; no code from untrusted sources | met | nonce-based scripts; Turnstile is the one third-party script (`csp.ts`) |
| 10.3.3 | Protection against subdomain takeover | not met | SR1-L11: the DNS records of `shaktiprime.com` have no review on record; in the pentest's scope |

## V11 Business logic
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 11.1.1 | Steps in order | met | every state change through `transition()` of its machine (`packages/domain/src/state-machines`) |
| 11.1.2 | Realistic human timing | not met | SR1-L4 |
| 11.1.3 | Limits per person for business actions | not met | SR1-L4: limits exist per batch (a sync push of 100 commands, an import's rows), not per person over time |
| 11.1.4 | Anti-automation against excessive calls | not met | SR1-L4 |
| 11.1.5 | Limits against business risks | met | credit checks, the PO approval limit, Price Master only, no discounts (`CLAUDE.md`, Architectural rules) |
| 11.1.6 | No time-of-check to time-of-use races | met | row locks in the definers, unique constraints with `constraintReasons`, idempotency keys (`idempotency-keys.test.ts`) |
| 11.1.7 | Monitoring of unusual business events | met | the Phase 2 alerts in Sentry (#272); outbox and job health (`apps/web/src/workers/jobs-check.ts`) |
| 11.1.8 | Alerts on automated attacks | met | the owner's mail at every tenth failed sign-in (`mail.signInAttempts`); Sentry's `job.failing` and `job.problem` alerts |

## V12 Files and resources
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 12.1.1 | No large files that fill storage | met | a size per purpose (`packages/domain/src/files/limits.ts`), bound into the pre-signed PUT |
| 12.1.2 | Compressed files checked for bombs | met | `packages/domain/src/imports/zip-guard.ts`; the office check (`apps/web/src/workers/files/office-check.ts`) |
| 12.1.3 | Quotas per person | not met | SR1-L4 |
| 12.2.1 | Content matches the expected type | met | the malware verdict, image re-encoding and the PDF refusal list before `ready` (`docs/07-security.md` §8) |
| 12.3.1 | Filenames not used by the file system | met | keys made by the server |
| 12.3.2 | Filename metadata validated | met | as 12.3.1 |
| 12.3.3 | No remote inclusion by filename | met | as 12.3.1 |
| 12.3.4 | Reflected file download prevented | met | fixed `content-disposition` names (`apps/web/src/print/purchase-order-file.ts`) |
| 12.3.5 | File metadata not passed to OS commands | met | no file reaches a shell |
| 12.3.6 | No execution of untrusted content | met | uploads are never served by the app |
| 12.4.1 | Uploads stored outside the web root | met | the private bucket (`infra/aws/files.yaml`) |
| 12.4.2 | Uploads scanned for malware | met | the file check worker (`apps/web/src/workers/files/handle-file-uploaded.ts`) |
| 12.5.1 | Only expected file types served | met | Next.js serves its own build output |
| 12.5.2 | Uploads never executed as HTML or script | met | another origin, refused types, signed addresses |
| 12.6.1 | Outbound requests to an allow-list | met | vendor hosts fixed in code or set in the environment; none from a person's input |

## V13 API and web service
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 13.1.1 | One set of encodings and parsers | met | UTF-8 JSON with Zod |
| 13.1.3 | No secrets in API addresses | not met | SR1-L2 |
| 13.1.4 | Authorisation at the route and the resource | met | each route checks its caller (session, bearer, signature or HMAC), then row security |
| 13.1.5 | Unexpected content types refused | met | `refuseNonJson()` (`apps/web/src/request-body.ts`) answers 415 on every route that takes a JSON body, each with its case in its suite; `apps/web/src/json-routes.test.ts` fails a new body-taking route until it is listed as JSON or exempt with its reason (the vendors' webhooks, the QStash workers, the local upload) |
| 13.2.1 | Only valid HTTP methods enabled | met | each route exports only its methods |
| 13.2.2 | JSON schema validation | met | Zod contracts for every body |
| 13.2.3 | CSRF protection on cookie routes | met | as 4.2.2 |
| 13.2.5 | The incoming content type checked | met | as 13.1.5: checked before the body is read on every JSON route (`apps/web/src/json-routes.test.ts` names each route's suite and its 415 case) |
| 13.2.6 | Messages protected in transit | met | the connector's HMAC, the providers' and QStash's signatures |
| 13.3.1 | XML schema validation | n/a | no XML or SOAP service |
| 13.3.2 | WS-Security | n/a | no SOAP service |
| 13.4.1 | GraphQL query limits | n/a | the BOS serves no GraphQL; Supabase's `anon` and `authenticated` roles reach no table (checked on the local database) |
| 13.4.2 | GraphQL authorisation at the business layer | n/a | as 13.4.1 |

## V14 Configuration
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 14.1.1 | Automated, repeatable builds | met | `ci.yml`, `release.yml` |
| 14.1.2 | Compiler hardening flags | n/a | no native code is compiled |
| 14.1.3 | Server configuration hardened | met | Amplify and Supabase managed; the database roles' timeouts (`migrate.ts:117`) |
| 14.1.4 | Redeployable from a runbook | met | `docs/runbooks/deploy.md` |
| 14.2.1 | Components up to date | met | Dependabot weekly; `pnpm audit` in CI |
| 14.2.2 | Unneeded features removed | met | Better Auth's HTTP endpoints off but the set-password link (`create-auth.ts:89`) |
| 14.2.3 | CDN assets with subresource integrity | met | no CDN asset is loaded; Turnstile, the one third-party script, cannot be pinned and is allowed by origin only |
| 14.2.4 | Components from trusted repositories | met | the npm registry, a one-day release age (`pnpm-workspace.yaml`, `minimumReleaseAge`) |
| 14.2.5 | An inventory of third-party components | met | `pnpm-lock.yaml` |
| 14.2.6 | Third-party libraries encapsulated | met | provider wrappers (`apps/web/src/integrations`); the import fences (`AGENTS.md` §3) |
| 14.3.2 | Debug modes off in production | met | `productionConfigProblems()` (`apps/web/src/auth/deps.ts:102`) |
| 14.3.3 | No version headers | met | `poweredByHeader: false` (`next.config.ts:54`) |
| 14.4.1 | A content type with its character set | met | Next.js and `Response.json` set it |
| 14.4.2 | API answers with `Content-Disposition: attachment` | partly met | SR1 part two (SR1-L9): `apiJson()` (`apps/web/src/api-failure.ts`) sets it on every error envelope and on the JSON answers of the `/api/v1` routes (`apps/web/src/request-body.test.ts`); the answers of F4's `/attendance/check-in` and `/expenses` (`apps/web/src/field-capture/routes.ts`, plain `Response.json`) are a follow-up |
| 14.4.3 | A Content-Security-Policy | met | per-request nonces (`proxy.ts`, `csp.ts`); JSON routes `default-src 'none'` |
| 14.4.4 | `X-Content-Type-Options: nosniff` | met | `next.config.ts:13` |
| 14.4.5 | HSTS | met | two years, sub-domains, preload |
| 14.4.6 | A Referrer-Policy | met | `strict-origin-when-cross-origin`; `no-referrer` on `/set-password` |
| 14.4.7 | Framing refused | met | `frame-ancestors 'none'` and `X-Frame-Options: DENY` |
| 14.5.1 | Only the methods in use accepted | met | as 13.2.1 |
| 14.5.2 | The Origin header not used for authentication | met | it is a CSRF check beside the session, never the caller's identity |
| 14.5.3 | A strict CORS allow-list | met | no route sends `Access-Control-Allow-Origin` |
| 14.5.4 | Proxy-added headers authenticated | met | the caller's address is taken from `X-Forwarded-For` only when it holds exactly one address (`apps/web/src/auth/client-address.ts`); the trial records what Amplify sends (ND5), and the pentest confirms it cannot be forged |

## SECURITY §9 and §11: the deferred items
| Item | State on 30-11-2026 | Next |
|---|---|---|
| §9 Supabase network restrictions to Amplify's compute and the workers | not in place on any environment | SR1-M4; the owner's, before production |
| §9 Production without point-in-time recovery, a copy every 6 hours | decided 11-12-2026: no point-in-time recovery; a copy every 6 hours, each kept about 24 hours, beside Supabase Pro's daily backups (7 days); the copies have not run (CodeBuild limit 0) | DR1 and the owner |
| §9 A protected production branch | in place: the ruleset on `main` and the environment `production` with the owner as reviewer (read back 12-11-2026, `docs/10-status.md`) | none |
| §9 Preview's access (`https://preview.shaktiprime.com`) | not checked here (a hosted setting) | the pentest's scope pack |
| §9 Upstash signing keys rotated; LiveKit credentials per environment | procedure in `docs/runbooks/deploy.md` §5; no rotation on record | the owner, every 6 months |
| §9 The connector's PC: encrypted settings, least-privilege service account, signed updates | built (TC1, `apps/tally-connector`, DPAPI) | checked on the client's PC at go-live |
| §11.4 Voice tokens act only as their person and expire | met in code and unit tests (`apps/web/src/auth/voice-principal.test.ts`, `packages/domain/tests/security/voice-cost.test.ts`) | none |
| §11.5 Realtime tokens cannot open another person's or company's channel | met in code and tests: the token route's tests (`apps/web/tests/realtime-token.test.ts`); the channel policies are a migration since SR1 part two (SR1-L12, `*_sr1_realtime_policies.sql`), tested against stand-in schemas (`packages/db/tests/security/realtime-policies.test.ts`), with readiness down while the spike's send policy remains | the read-only check on dev before its first migrate run (SR1 part two's review, finding 6), then the spike on a hosted project (`docs/04-architecture-appendix/realtime.md` §7) |
| §11.7 WhatsApp documents file only against the sending customer | the document vault is J3's (in the queue) | after the queue |
| §11.8 Aadhaar digits never in storage, logs or model payloads | the runner's masking and its tests (`run-command-masking.test.ts`, `identity-in-text.test.ts`); the OCR worker's rules; the vault's masked copies are J3's | after the queue |
| §11.10 Dialling blocked outside TRAI hours, for DND without consent and on the wrong series | met (`packages/domain/tests/commands/click-to-dial.test.ts`, `apps/web/tests/click-to-dial.test.ts`) | none |

## Dependency and secret scans
- **`pnpm audit`** (30-11-2026, every workspace, 1,893 packages): no advisory beyond the reviewed exceptions; it prints "3 ignored: 3 moderate". The six accepted advisories and their reasons are in `pnpm-workspace.yaml` (`auditConfig.ignoreGhsas`); each reaches only a build or development tool. `docs/10-status.md` lists three moderate Dependabot alerts in the same tools.
- **The lockfile:** pinned (`pnpm install --frozen-lockfile` in CI), with a one-day minimum release age; one override (`uuid` under `exceljs`, for GHSA-w5hq-g745-h8pq).
- **Secret scan:** CI runs gitleaks v8.24.3 over the whole history of every branch (`ci.yml:191`), with ten accepted fingerprints in `.gitleaksignore`. This review could not run gitleaks (the seat runs no Docker); a pattern search of all 3,610 commits for AWS keys, Anthropic keys, private key blocks, GitHub and Slack tokens, Google API keys, Stripe live keys and three-part JWTs found none.

## After the queue
Part two walks these slices once they merge, against the same requirements: J3 customer documents and requirements, H3 stock counts, FN3 collections, J6 QC and labour cost lines, FN4, F4, D2, TC3, J9 and TC4; and the slices built beside this one, AU1, DP1, HP1 and LT1. DP1 answers SR1-M5 (8.3.2, 8.3.3) and J3 the deferred items §11.7 and §11.8.

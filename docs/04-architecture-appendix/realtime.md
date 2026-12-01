# Spike: Supabase Realtime with BOS-signed tokens

**Status (04-10-2026):** deferred by the owner's decision of 29-09-2026: it runs on the production site with the client's domain. Owner: the developer, once that site exists. The BOS side is built and tested locally; nothing has run against Supabase yet. Supabase's third-party auth lists named vendors only, so the run uses option (a) of §6: the BOS signing key imported into the project's JWT signing keys as a standby key.
**Design:** `docs/03-roadmap-appendix/backend-weeks-3-5.md` §2.5 · **Decision:** ADR 0003 · **Audit:** M1, M15 · **Fallback:** the notification centre polls every 15 seconds while its tab is visible (blueprint risk 15; the interval is set in `docs/03-roadmap-appendix/phase1.md` §2).

## 1. What is built
| Piece | Where |
|---|---|
| ES256 keys from `BOS_JWT_CURRENT_KEY` and `BOS_JWT_NEXT_KEY` (private P-256 JWK JSON, `kid` from the key or its RFC 7638 thumbprint), parsed on first use, never at import | `apps/web/src/realtime/keys.ts` |
| Token minting: `sub`, `entity_ids` (the principal's, narrowed by the entity switcher), `bos_role`, `role: authenticated`, `aud: shakti-realtime`, `iss` = origin of `BETTER_AUTH_URL`, `iat`, `exp` = `iat` + 15 min at most, `jti`; header `alg: ES256`, `kid`, `typ: JWT` | `apps/web/src/realtime/token.ts` |
| `POST /api/v1/realtime/token`: signed-in person only (`currentPrincipal()`), another site's origin refused, agents and people with no entity in scope refused, `no-store`; answers the token, its expiry and the channels it opens; error envelope with `unauthorized` (401, with `totp_required` when the authenticator app is missing), `forbidden` (403), `integration_unavailable` (503, keys or issuer missing or broken), `internal` (500) | `apps/web/src/app/api/v1/realtime/token/route.ts`, `apps/web/src/realtime/handlers.ts` |
| `GET /.well-known/openid-configuration` (cached 1 h) and `GET /.well-known/jwks.json` (current then next public key, cached 5 min) | `apps/web/src/app/.well-known/*` |
| Shapes: `RealtimeTokenRequest` (empty), `RealtimeClaims` (strict; `bos_role` a staff role, at least one entity, life of 15 minutes at most) and `RealtimeTokenResponse` (`token`, `expiresAt`, `channels`) from the published contracts (`packages/contracts/src/api/realtime.ts`); `JwksResponse` and `OpenIdConfiguration` checked locally | `apps/web/src/realtime/claims.ts` |
| Key generator (stdout only) | `pnpm --silent --filter web realtime-keys` |
| `realtime.messages` policies for `user:{id}`, `entity:{id}:queue`, `entity:{id}:board` (listen only) | The migration `*_sr1_realtime_policies.sql`, which applies them where `realtime.messages` exists and drops the spike-only policy; `docs/04-architecture-appendix/realtime/realtime-policies.sql` is the same text for a hand run |
| A spike-only policy that lets a token send on its own user channel, for the broadcast timing | `docs/04-architecture-appendix/realtime/spike-only-latency.sql` |
| The spike script | `pnpm --filter web realtime-spike` (`apps/web/scripts/realtime-spike.ts`; refuses to run when `CI` is set) |

Tested locally: unit tests `apps/web/src/realtime/*.test.ts` (signing and verification against the published key list, rotation, claims, 15-minute cap, expiry, wrong issuer, wrong audience, unpublished key, refusal without a session, refusal of agents and of another origin, missing or broken keys) and the security-suite test `apps/web/tests/realtime-token.test.ts` (a real Better Auth session on Postgres resolved to the token's `sub`, `entity_ids` and `bos_role`; the entity switcher narrows `entity_ids`; signed-out and missing sessions refused; an Executive without an authenticator app refused).

## 2. What the user supplies
1. The **Supabase project behind the production site** (Mumbai) with the Data API switched off, or exposing no schema (DEPLOY §1.1).
2. The **production site on the client's domain** with `BETTER_AUTH_URL` set to its address and `BOS_JWT_CURRENT_KEY` set.
3. For the script, on the machine that runs it: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (the project's publishable key; never the service role key), `BETTER_AUTH_URL` and `BOS_JWT_CURRENT_KEY` with the **same values as the deployment**, `REALTIME_SPIKE_USER_ID` (any UUIDv7, ideally a real user id), `REALTIME_SPIKE_ENTITY_ID` (in scope, for example `1`), `REALTIME_SPIKE_OTHER_ENTITY_ID` (out of scope, for example `2`) and optionally `REALTIME_SPIKE_ROUNDS` (default 20).

## 3. Steps
1. Make the key: `pnpm --silent --filter web realtime-keys` and paste the one line straight into the deployment's `BOS_JWT_CURRENT_KEY` (and the local shell that runs the script). Redeploy.
2. Check the deployment: `https://<deployment>/.well-known/jwks.json` lists one key whose `kid` matches the stderr line of step 1; `/.well-known/openid-configuration` names the deployment as `issuer`.
3. In Supabase, Project Settings › JWT Keys: import the BOS signing key of step 1 (the same JWK, with its `kid`) as a **standby key**, and leave it in standby, so the project verifies the tokens the BOS signs while Supabase keeps signing its own with its current key. Check that the project's key list (`https://<project>.supabase.co/auth/v1/.well-known/jwks.json`) shows the BOS `kid`. If the project does not accept the import, stop here and record it; the fallback is polling (§6).
4. SQL editor: run `docs/04-architecture-appendix/realtime/realtime-policies.sql`, then `docs/04-architecture-appendix/realtime/spike-only-latency.sql`. Run the checks at the bottom of the first file.
5. In Realtime settings, switch off "Allow public access" so every channel is private.
6. Run `pnpm --filter web realtime-spike`. It prints PASS or FAIL per check on stderr and a JSON report on stdout; save the report under `docs/04-architecture-appendix/realtime/` with the date.
7. Drop the spike-only policy: `drop policy bos_spike_self_send on realtime.messages;`. Readiness (`/api/v1/health/ready`) answers 503 while it exists. The Realtime policies migration drops it only when it first runs on a project, and the migrator runs each migration once, so a spike policy made after that stays until it is dropped by hand here.
8. Record the results in §7 and set the status line.

## 4. Pass criteria (design §2.5)
- User A joins `user:{A}`, `entity:{e}:queue` and `entity:{e}:board` for an entity in the token.
- User A is refused `user:{B}` and `entity:{other}:queue`.
- A token with another audience, an expired token and a token signed by an unpublished key (under the published `kid`) are refused on every channel.
- The Data API refuses the token (`/rest/v1/`, `/rest/v1/entities`, `/rest/v1/users` answer 4xx).
- Latency recorded: join p50 and p95, broadcast round trip p50 and p95. The spike records them; there is no target in the design beyond "usable for screen refreshes", so a join p95 above 1 s or a broadcast p95 above 500 ms from Mumbai is flagged for review rather than failed.

## 5. Key rotation (every 6 months, ADR 0003)
The key list carries two slots. Tokens live 15 minutes; the key list is cached for 5 minutes by relying parties.
1. `realtime-keys` → set as `BOS_JWT_NEXT_KEY`, import it into Supabase as a second standby key, redeploy. Check `/.well-known/jwks.json` and the project's key list both show the two keys.
2. Wait at least 10 minutes (the list's cache and Supabase's own), then swap: the new key into `BOS_JWT_CURRENT_KEY`, the old one into `BOS_JWT_NEXT_KEY`; redeploy. New tokens carry the new `kid`; old tokens still verify.
3. Wait at least 30 minutes, clear `BOS_JWT_NEXT_KEY`, revoke the old key in Supabase, redeploy.
The unit test "survives a rotation" in `apps/web/src/realtime/token.test.ts` walks these three steps.

## 6. Known risks to settle in the run
- **How Supabase trusts the BOS.** Supabase's third-party auth lists named vendors only, so a custom OIDC issuer is not the route. The run uses (a): the BOS signing key imported into the project's JWT signing keys as a standby key (step 3). If the import is refused, the fallback is (b), polling, which runs today. Record which one was used.
- **`role` claim.** The token sets `role: authenticated` on purpose (AUDIT M15); the Data API check proves it opens nothing.
- **Presence and sending.** The policies allow listening only. Server-side broadcasts come from the notify worker after commit (ADR 0005), built in Phase 1.

## 7. Results
Not run yet.

## Measured (G2)
**20-11-2026:** the screen-pop by Realtime is not measured: Realtime runs only on a hosted project, and this slice called none. The local poll's figure (p50 1,650 ms, p95 2,938 ms, TEL-05's 2 seconds missed by the poll's own wait) is in [exotel.md](exotel.md). The same command measures the Realtime transport, which it reads from the page's socket to the project: `pnpm --filter web exec tsx tests/measures/g2.ts screen-pop --base-url https://shakti-prime-dev.vercel.app --hosted-run-approved --rounds 30`, with the variables [exotel.md](exotel.md) names. It waits on `SCREEN_POP_TRANSPORT=realtime`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `BOS_JWT_CURRENT_KEY` on dev, and on Exotel's incoming secret and a caller with customers on dev; the owner's go-ahead runs it.

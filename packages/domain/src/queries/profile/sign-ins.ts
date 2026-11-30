import { OwnSignInsDto, SESSION_ABSOLUTE_SECONDS } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/** A person has a handful of sign-ins at most; this many is every one they could recognise. */
const MOST_SIGN_INS = 50;

/**
 * Settings › Profile, "Where you are signed in" (SR1-L1): the caller's own website sessions that
 * still work (not ended, not idle past their expiry, not past the absolute limit) and phones still
 * signed in to the field app, newest first. `currentSessionId` is the session the page was opened
 * in, which the server action takes from the session itself, never from the browser. The token
 * and hash columns are never selected; `app_user` and `app_reader` have no grant on them.
 */
export async function listOwnSignIns(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  currentSessionId: string | undefined,
  now: Date,
): Promise<OwnSignInsDto> {
  checkPermission(ctx.principal, 'profile.write', 'own');
  const s = schema.sessions;
  const d = schema.mobileDevices;
  const startedAfter = new Date(now.getTime() - SESSION_ABSOLUTE_SECONDS * 1000);
  const [sessions, phones] = await Promise.all([
    ctx.tx
      .select({
        id: s.id,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
      })
      .from(s)
      .where(
        and(
          eq(s.userId, ctx.principal.id),
          isNull(s.revokedAt),
          gt(s.expiresAt, now),
          gt(s.createdAt, startedAfter),
        ),
      )
      .orderBy(desc(s.createdAt), desc(s.id))
      .limit(MOST_SIGN_INS),
    ctx.tx
      .select({
        id: d.id,
        name: d.name,
        platform: d.platform,
        appVersion: d.appVersion,
        signedInAt: d.signedInAt,
        lastSeenAt: d.lastSeenAt,
      })
      .from(d)
      .where(and(eq(d.userId, ctx.principal.id), isNull(d.revokedAt)))
      .orderBy(desc(d.signedInAt), desc(d.id))
      .limit(MOST_SIGN_INS),
  ]);
  return OwnSignInsDto.parse({
    sessions: sessions.map((r) => ({
      ...r,
      current: r.id === currentSessionId,
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
    })),
    phones: phones.map((r) => ({
      ...r,
      signedInAt: r.signedInAt.toISOString(),
      lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
    })),
  });
}

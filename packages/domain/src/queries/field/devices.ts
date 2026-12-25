import {
  hasGrant,
  ListMobileDevicesInput,
  MobileDeviceListDto,
  MobileDeviceRevokeReasonSchema,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { desc, eq, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { assertPersonInRequest } from '../admin/person-in-request';
import { parseQueryInput } from '../parse-input';

/**
 * One person's phones, newest sign-in first, for Admin › People, so a holder of
 * `field.device.revoke` can sign one out (docs/03-roadmap-appendix/phase4.md §6.4). Only the
 * columns without a secret are granted to the request roles. Row security shows a user
 * administrator the phones of every company, so somebody with no role in the request's companies is
 * refused here, as on their own page. A person has a handful at most, so fifty is every one.
 */
export async function listMobileDevices(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<MobileDeviceListDto> {
  const input = parseQueryInput(ListMobileDevicesInput, rawInput, 'field.devices.list');
  checkPermission(ctx.principal, 'field.device.revoke', 'entity');
  await assertPersonInRequest(ctx, input.userId);
  const mayRecord = hasGrant(ctx.principal.permissions, 'privacy.write', 'entity');
  const d = schema.mobileDevices;
  const rows = await ctx.tx
    .select({
      id: d.id,
      userId: d.userId,
      name: d.name,
      platform: d.platform,
      appVersion: d.appVersion,
      signedInAt: d.signedInAt,
      lastSeenAt: d.lastSeenAt,
      revokedAt: d.revokedAt,
      revokedReason: d.revokedReason,
      // G4: the sync columns the auth module keeps (no secret among them).
      lastSyncedAt: d.lastSyncedAt,
      syncFailures: d.syncFailures,
      syncFailingSince: d.syncFailingSince,
      photosWaiting: d.photosWaiting,
      oldestPhotoAt: d.oldestPhotoAt,
      commandsWaiting: d.commandsWaiting,
      statusReportedAt: d.statusReportedAt,
      // fu-phone-empty: the order to empty it, and what the phone has said of it.
      emptyAskedAt: d.emptyAskedAt,
      emptyToldAt: d.emptyToldAt,
      emptiedAt: d.emptiedAt,
      emptiedChanges: d.emptiedChanges,
      emptiedPhotos: d.emptiedPhotos,
    })
    .from(d)
    .where(eq(d.userId, input.userId))
    .orderBy(desc(d.signedInAt), desc(d.id))
    .limit(50);
  // The installation's id is no request role's to read: a narrow definer says which of them were
  // emptied under a colleague's sign-in, and nothing else of it.
  const gone = (await ctx.tx.execute(
    sql`select t.id from app.phones_emptied_with_another(${input.userId}::uuid) as t(id)`,
  )) as unknown as { id: string }[];
  const emptiedWithColleague = new Set(gone.map(({ id }) => id));
  return MobileDeviceListDto.parse(
    rows.map(
      ({
        lastSyncedAt,
        syncFailingSince,
        photosWaiting,
        oldestPhotoAt,
        commandsWaiting,
        statusReportedAt,
        emptyAskedAt,
        emptyToldAt,
        emptiedAt,
        emptiedChanges,
        emptiedPhotos,
        ...r
      }) => ({
        ...r,
        signedInAt: r.signedInAt.toISOString(),
        lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
        revokedAt: r.revokedAt?.toISOString() ?? null,
        revokedReason:
          r.revokedReason === null ? null : MobileDeviceRevokeReasonSchema.parse(r.revokedReason),
        lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
        syncFailingSince: syncFailingSince?.toISOString() ?? null,
        // The check constraint keeps the report's columns null together.
        waiting:
          statusReportedAt === null || photosWaiting === null || commandsWaiting === null
            ? null
            : {
                changes: commandsWaiting,
                photos: photosWaiting,
                oldestPhotoAt: oldestPhotoAt?.toISOString() ?? null,
                reportedAt: statusReportedAt.toISOString(),
              },
        // The check constraints keep the word that it is done with the order; the counts, both or
        // neither, are as the phone had them.
        empty:
          emptyAskedAt === null
            ? null
            : {
                askedAt: emptyAskedAt.toISOString(),
                toldAt: emptyToldAt?.toISOString() ?? null,
                emptied:
                  emptiedAt === null
                    ? null
                    : {
                        at: emptiedAt.toISOString(),
                        changes: emptiedChanges,
                        photos: emptiedPhotos,
                      },
                mayRecord,
              },
        emptiedWithColleague: emptiedWithColleague.has(r.id),
      }),
    ),
  );
}

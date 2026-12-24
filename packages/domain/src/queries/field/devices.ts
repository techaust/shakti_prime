import {
  hasGrant,
  ListMobileDevicesInput,
  MobileDeviceListDto,
  MobileDeviceRevokeReasonSchema,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { desc, eq } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/**
 * One person's phones, newest sign-in first, for Admin › Team members, so a holder of
 * `field.device.revoke` can sign one out (docs/03-roadmap-appendix/phase4.md §6.4). Only the
 * columns without a secret are granted to the request roles; row security keeps the phones to the
 * people the caller may sign out. A person has a handful at most, so fifty is every one.
 */
export async function listMobileDevices(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  rawInput: unknown,
): Promise<MobileDeviceListDto> {
  const input = parseQueryInput(ListMobileDevicesInput, rawInput, 'field.devices.list');
  checkPermission(ctx.principal, 'field.device.revoke', 'entity');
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
        // The check constraints keep the counts with the word that it is done, and that word with
        // the order.
        empty:
          emptyAskedAt === null
            ? null
            : {
                askedAt: emptyAskedAt.toISOString(),
                toldAt: emptyToldAt?.toISOString() ?? null,
                emptied:
                  emptiedAt === null || emptiedChanges === null || emptiedPhotos === null
                    ? null
                    : {
                        at: emptiedAt.toISOString(),
                        changes: emptiedChanges,
                        photos: emptiedPhotos,
                      },
                mayRecord,
              },
      }),
    ),
  );
}

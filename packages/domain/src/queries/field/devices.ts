import {
  ListMobileDevicesInput,
  MobileDeviceListDto,
  MobileDeviceRevokeReasonSchema,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { desc, eq } from 'drizzle-orm';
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
      }),
    ),
  );
}

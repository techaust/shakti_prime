import { DomainError } from '@shakti/contracts';

/**
 * Refuses a save over a setting somebody changed since the one who saves it read it: a setting's
 * command takes the whole row, so the older form would put the other's change back without a word.
 * Called on the locked row, so two who save at once take turns and the second is told.
 */
export function assertSettingAsRead(
  row: { updatedAt: Date },
  expectedUpdatedAt: string | undefined,
): void {
  if (row.updatedAt.toISOString() !== expectedUpdatedAt) {
    throw new DomainError('conflict', 'the setting changed since the form read it', {
      reason: 'hr_setting_changed_meanwhile',
    });
  }
}

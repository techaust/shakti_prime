import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { SyncProjectRecord } from '@shakti/contracts';
import type { Reading } from '../capture/position';
import { Body } from '../components/ui';
import { t } from '../i18n';

/** A section's heading on a job screen. */
export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="text-h2 font-semibold text-text">
      {children}
    </Text>
  );
}

/** Whose job a screen's work is for: the customer and the job's number, under the title. */
export function JobLine({
  project,
}: {
  project: Pick<SyncProjectRecord, 'customerName' | 'projectNo'> | undefined;
}) {
  return project === undefined ? null : (
    <Body>{`${project.customerName ?? t('jobs.noCustomer')} · ${project.projectNo}`}</Body>
  );
}

/** A bordered block of a job screen. */
export function Card({ children }: { children: ReactNode }) {
  return <View className="gap-2 rounded-lg border border-border bg-surface p-4">{children}</View>;
}

/** A label and its value, one under the other. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-1">
      <Text className="text-caption text-text-muted">{label}</Text>
      <Text className="text-body-phone text-text">{children}</Text>
    </View>
  );
}

/** Five decimals: about a metre, as a map app reads a position. */
export const coordinate = (value: number) => value.toFixed(5);

/** Where a photo is being taken, or that the phone has no position for it (FLD-01). */
export function PositionLine({ position }: { position: Reading }) {
  return position === 'pending' ? (
    <Body muted>{t('checkIn.locating')}</Body>
  ) : position === undefined ? (
    <Body muted>{t('photos.noPosition')}</Body>
  ) : (
    <Body muted>
      {t('photos.position', { lat: coordinate(position.lat), lng: coordinate(position.lng) })}
    </Body>
  );
}

'use client';

import type { PhotoCaptureDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '../../screens/format';

/** A position as people read it on a map app: five decimals, about a metre. */
const coordinate = (value: number) => value.toFixed(5);

/**
 * F3 (PRD FLD-01): where and when a field photo was taken, as the phone read them, on one line
 * under the photo. A photo taken with location off or with no fix says so; a photo with no
 * reading at all (one uploaded on the website) says that nothing was recorded.
 */
export function PhotoPlace({ capture }: { capture: PhotoCaptureDto | null }) {
  const t = useTranslations('fieldPhotos');
  if (capture?.capturedAt == null) {
    return <span className="text-text-muted text-sm">{t('noPlace')}</span>;
  }
  const time = formatDateTime(capture.capturedAt);
  return (
    <span className="text-text-muted text-sm" data-dynamic>
      {capture.lat === null || capture.lng === null
        ? t('noPosition', { time })
        : capture.accuracyM === null
          ? t('takenAt', { time, lat: coordinate(capture.lat), lng: coordinate(capture.lng) })
          : t('taken', {
              time,
              lat: coordinate(capture.lat),
              lng: coordinate(capture.lng),
              metres: capture.accuracyM,
            })}
    </span>
  );
}

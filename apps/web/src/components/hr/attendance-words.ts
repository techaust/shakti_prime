import type { AttendanceToDecideDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { istTime } from '../../screens/attendance';

export interface SaidOfDecision {
  /** What happened, or what is asked for, without its full stop. */
  what: string;
  /** Why it waits, or the person's own reason. */
  why: string;
}

/** What a check-in or a correction says, in words, on its row, its page and its question alike. */
export async function decisionWords(): Promise<(row: AttendanceToDecideDto) => SaidOfDecision> {
  const t = await getTranslations('teamAttendance');
  return (row) => {
    if (row.kind === 'correction') {
      const [inAt, outAt] = [istTime(row.checkInAt), istTime(row.checkOutAt)];
      return {
        what:
          inAt === ''
            ? t('happened.askOut', { time: outAt })
            : outAt === ''
              ? t('happened.askIn', { time: inAt })
              : t('happened.askBoth', { in: inAt, out: outAt }),
        why: t('happened.quote', { reason: row.reason }),
      };
    }
    const came = row.type === 'office_in' || row.type === 'site_in';
    const when = t(came ? 'happened.in' : 'happened.out', { time: istTime(row.occurredAt) });
    const { placeName: place, distanceM: metres } = row;
    const away = row.cause === 'outside' && metres !== null;
    return {
      what: away
        ? row.atSite
          ? t('happened.awaySite', { when, metres })
          : place === null
            ? t('happened.awayUnnamed', { when, metres })
            : t('happened.away', { when, metres, place })
        : row.atSite
          ? t('happened.nearSite', { when })
          : place === null
            ? when
            : t('happened.near', { when, place }),
      why: t(`cause.${row.cause}`),
    };
  };
}

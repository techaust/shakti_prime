import type { AttendanceToDecideDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { istTime } from '../../screens/attendance';

export interface SaidOfDecision {
  /** What happened, or what is asked for, without its full stop. */
  what: string;
  /** What a correction does to the times accepted for the day before, without its full stop. */
  before?: string;
  /** Why it waits, or the person's own reason. */
  why: string;
}

/** What a check-in or a correction says, in words, on its row, its page and its question alike. */
export async function decisionWords(): Promise<(row: AttendanceToDecideDto) => SaidOfDecision> {
  const t = await getTranslations('teamAttendance');
  /** The times accepted before: the ones this one takes the place of, and the ones that stay. */
  const accepted = (row: Extract<AttendanceToDecideDto, { kind: 'correction' }>) => {
    const pairs = [
      [row.accepted?.checkInAt ?? null, row.checkInAt],
      [row.accepted?.checkOutAt ?? null, row.checkOutAt],
    ] as const;
    const times = (which: (asked: string | null, stood: string) => boolean) =>
      new Intl.ListFormat('en-IN').format(
        pairs.flatMap(([stood, asked]) =>
          stood !== null && which(asked, stood) ? [istTime(stood)] : [],
        ),
      );
    const goes = times((asked, stood) => asked !== null && asked !== stood);
    const stays = times((asked, stood) => asked === null || asked === stood);
    return [
      ...(goes === '' ? [] : [t('happened.replaces', { times: goes })]),
      ...(stays === '' ? [] : [t('happened.keeps', { times: stays })]),
    ].join('. ');
  };
  return (row) => {
    if (row.kind === 'correction') {
      const [inAt, outAt] = [istTime(row.checkInAt), istTime(row.checkOutAt)];
      const before = accepted(row);
      return {
        ...(before === '' ? {} : { before }),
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
          ? t(row.cause === 'no_job_site' ? 'happened.atJob' : 'happened.nearSite', { when })
          : place === null
            ? when
            : t('happened.near', { when, place }),
      why: t(`cause.${row.cause}`),
    };
  };
}

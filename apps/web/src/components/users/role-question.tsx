'use client';

import type { RoleChangeDto, VisitsAsRead } from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { readRoleChange } from '../../actions/admin';
import { standingLines, visitsSeen } from '../../screens/leaving';
import { useRefusal } from '../leaving/use-act';
import { useFactsAsked } from '../leaving/use-facts-asked';
import { VisitsAsked } from '../leaving/visits-asked';
import type { CommandFailure } from '../screens/use-command';

/**
 * Before roles are saved that close what stands in the person's name: their visits one by one, and
 * the rest by how much and where (docs/runs/phase7/fu-booked-and-away.md). What it showed of the
 * visits goes with the save, so that one booked meanwhile is read before it.
 */
export function RoleQuestion({
  name,
  input,
  first,
  companies,
  plans,
  pending,
  failure,
  onClose,
  onConfirm,
}: {
  name: string;
  /** The person and the roles chosen, as `readRoleChange` takes them. */
  input: object;
  /** What stood as the form was saved. */
  first: RoleChangeDto;
  companies: Readonly<Record<number, string>>;
  plans: boolean;
  pending: boolean;
  /** Why the save was refused, once it was pressed here. */
  failure: CommandFailure | undefined;
  onClose: () => void;
  onConfirm: (seen: VisitsAsRead) => void;
}) {
  const t = useTranslations('users.rolesDialog.question');
  const lines = useTranslations('leaving.standing.line');
  const stands = useTranslations('leaving.question');
  const common = useTranslations('common');
  const refusal = useRefusal(failure);
  const { facts, coming, unread } = useFactsAsked(readRoleChange, input, failure, first);
  const standing = standingLines((facts ?? first).standing, companies).lines;
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('title', { name })}
      detail={
        <>
          <span className="block">{t('detail')}</span>
          <VisitsAsked
            of="role"
            visits={facts?.visits}
            coming={coming}
            unread={unread}
            plans={plans}
          />
          {standing.length === 0 ? null : (
            <span className="mt-2 block">
              {t('standing')}
              {standing.map((line) => (
                <span key={line.kind} className="block">
                  {stands('standingLine', {
                    what: lines(line.kind, { count: line.count }),
                    where: line.where,
                  })}
                </span>
              ))}
            </span>
          )}
        </>
      }
      confirmLabel={t('confirm')}
      keepLabel={t('keep')}
      pending={pending}
      error={refusal}
      failed={common('openFailed')}
      onConfirm={() => {
        onConfirm(visitsSeen(facts?.visits));
      }}
    />
  );
}

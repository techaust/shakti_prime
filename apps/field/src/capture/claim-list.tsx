import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Actions,
  Button,
  EmptyState,
  Icon,
  Notice,
  Page,
  Rows,
  StateLabel,
  type IconName,
  type StateTone,
} from '../components/ui';
import { useTextSize } from '../components/text-size';
import { dayOf } from '../dates';
import { t, type MessageKey } from '../i18n';
import { describeConflict } from '../sync/describe';
import { rupees, toBePaidBack, type RefusedClaim } from './capture';
import type { ClaimRow, ClaimStanding, OfficeClaim } from './claims';

/** Where a claim stands: its word, its colour and its icon. */
const STANDINGS: Record<ClaimStanding, { key: MessageKey; tone: StateTone; icon: IconName }> = {
  onPhone: { key: 'expenses.unsent.onPhone', tone: 'warning', icon: 'needsYou' },
  toChoose: { key: 'expenses.unsent.toChoose', tone: 'warning', icon: 'needsYou' },
  refused: { key: 'expenses.unsent.refused', tone: 'warning', icon: 'needsYou' },
  draft: { key: 'expenses.states.draft', tone: 'warning', icon: 'needsYou' },
  toSend: { key: 'expenses.unsent.toSend', tone: 'info', icon: 'waits' },
  submitted: { key: 'expenses.states.submitted', tone: 'info', icon: 'waits' },
  manager_approved: { key: 'expenses.states.manager_approved', tone: 'info', icon: 'waits' },
  approved: { key: 'expenses.states.approved', tone: 'success', icon: 'done' },
  rejected: { key: 'expenses.states.rejected', tone: 'danger', icon: 'wentWrong' },
  reimbursed: { key: 'expenses.states.reimbursed', tone: 'neutral', icon: 'done' },
};

export function StandingLabel({ standing }: { standing: ClaimStanding }) {
  const { key, tone, icon } = STANDINGS[standing];
  return (
    <StateLabel tone={tone} icon={icon}>
      {t(key)}
    </StateLabel>
  );
}

/** Why the office refused a change of a claim, and what to do in it. */
export const refusedWhy = (refused: Pick<RefusedClaim, 'name' | 'reason'>): MessageKey =>
  describeConflict({ ...refused, status: 'rejected', input: {}, server: null }).why;

/** Whether the person can still change it: the others are only read. */
export const isOpen = (standing: ClaimStanding) =>
  standing === 'onPhone' || standing === 'draft' || standing === 'refused';

/** What is still to come back to the person, then each of their claims with where it stands. */
export function ClaimList({
  rows,
  office,
  companies,
  sent,
  empty,
  notDone,
  onNew,
  onOpen,
  onChoose,
}: {
  rows: readonly ClaimRow[];
  office: readonly OfficeClaim[];
  companies: readonly { entityId: number; name: string }[];
  /** A claim was sent for approval a moment ago. */
  sent: boolean;
  /** What stands in place of a list with nothing in it. */
  empty: { title: string; detail: string };
  /** The phone could not open a refused claim again. */
  notDone: boolean;
  /** Undefined where the person has no company to claim from yet. */
  onNew: (() => void) | undefined;
  onOpen: (id: string) => void;
  /** Opens where one of two versions of a claim is chosen. */
  onChoose: () => void;
}) {
  const several = companies.length > 1;
  return (
    <Page
      title={t('expenses.title')}
      {...(onNew === undefined
        ? {}
        : {
            actions: <Actions main={<Button label={t('expenses.newClaim')} onPress={onNew} />} />,
          })}
    >
      {notDone ? <Notice>{t('drafts.notDone')}</Notice> : null}
      {sent ? <Notice tone="info">{t('expenses.sent')}</Notice> : null}
      {rows.length === 0 ? (
        <EmptyState {...empty} />
      ) : (
        <>
          <PaidBack office={office} />
          <Rows label={t('expenses.title')}>
            {rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                company={
                  several ? companies.find((c) => c.entityId === row.entityId)?.name : undefined
                }
                onOpen={row.standing === 'toChoose' ? onChoose : onOpen}
              />
            ))}
          </Rows>
        </>
      )}
    </Page>
  );
}

/** The sum of the claims sent and neither paid back nor turned down, and what it is made of. */
function PaidBack({ office }: { office: readonly OfficeClaim[] }) {
  const of = (...states: string[]) =>
    toBePaidBack(office.filter((claim) => states.includes(claim.state)));
  const approved = of('approved');
  const waiting = of('submitted', 'manager_approved');
  const parts = [
    approved === '0.00' ? undefined : t('expenses.owedApproved', { amount: rupees(approved) }),
    waiting === '0.00' ? undefined : t('expenses.owedWaiting', { amount: rupees(waiting) }),
  ].filter((part) => part !== undefined);
  return (
    <View accessible className="gap-1 rounded-xl bg-surface-2 p-4">
      <Text className="text-body-phone text-text-muted">{t('expenses.owed')}</Text>
      <Text
        maxFontSizeMultiplier={1.6}
        className="text-h1 font-semibold text-text"
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {t('expenses.rupees', { amount: rupees(toBePaidBack(office)) })}
      </Text>
      <Text className="text-body-phone text-text-muted">
        {parts.length === 0
          ? t('expenses.owedNothing')
          : t('expenses.owedFrom', { parts: parts.join(', ') })}
      </Text>
    </View>
  );
}

function Row({
  row,
  company,
  onOpen,
}: {
  row: ClaimRow;
  company: string | undefined;
  onOpen: (id: string) => void;
}) {
  const { stacked } = useTextSize();
  const day = dayOf(row.at);
  const spends = [t('expenses.spends', { count: row.spends }), company]
    .filter((v) => v !== undefined)
    .join(', ');
  const total = t('expenses.rupees', { amount: rupees(row.total) });
  const why =
    row.standing === 'refused' && row.refused !== null
      ? t(refusedWhy(row.refused))
      : row.standing !== 'rejected'
        ? undefined
        : row.reason === null
          ? t('expenses.askWhy')
          : t('expenses.turnedDownWhy', { reason: row.reason });
  const choose = row.standing === 'toChoose';
  const crossed = choose
    ? t('expenses.twoVersions')
    : row.crossed
      ? t('expenses.typedAfter')
      : undefined;
  const opens = isOpen(row.standing) || row.crossed || choose;
  const words = [day, spends, total, t(STANDINGS[row.standing].key), why, crossed]
    .filter((v) => v !== undefined)
    .join(', ');
  const inside: ReactNode = (
    <>
      <View className="flex-1 gap-1">
        <View className={stacked ? 'gap-1' : 'flex-row items-start justify-between gap-3'}>
          <Text className="shrink text-body-phone font-medium text-text">{day}</Text>
          <Text
            className="shrink-0 text-body-phone font-semibold text-text"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {total}
          </Text>
        </View>
        <Text className="text-body-phone text-text-muted">{spends}</Text>
        {/* On a line of its own: beside the day, a long one left no room for it. */}
        <View className="items-start">
          <StandingLabel standing={row.standing} />
        </View>
        {why === undefined ? null : <Text className="text-body-phone text-text">{why}</Text>}
        {crossed === undefined ? null : (
          <Text className="text-body-phone text-text">{crossed}</Text>
        )}
      </View>
      {/* The room of the arrow stays, so that the amounts stand under one another. */}
      <View className="w-4">
        {opens ? <Icon name="open" color="text-subtle" size={16} /> : null}
      </View>
    </>
  );
  return opens ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words}
      onPress={() => {
        onOpen(row.id);
      }}
      className="min-h-control flex-row items-center gap-3 border-b border-border py-3 active:bg-surface-2"
    >
      {inside}
    </Pressable>
  ) : (
    <View
      accessible
      accessibilityLabel={words}
      className="min-h-control flex-row items-center gap-3 border-b border-border py-3"
    >
      {inside}
    </View>
  );
}

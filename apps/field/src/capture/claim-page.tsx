import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Actions,
  Band,
  Body,
  Button,
  Choice,
  ChoiceGroup,
  Fact,
  Facts,
  Icon,
  More,
  Notice,
  Page,
  Question,
  Rows,
  Section,
} from '../components/ui';
import { useTextSize } from '../components/text-size';
import { dayOf } from '../dates';
import { t, type MessageKey } from '../i18n';
import { Picture, usePhoto } from '../uploads/photo-state';
import {
  dayTyped,
  draftProblem,
  lineGaps,
  moneyText,
  rupees,
  type DraftLine,
  type DraftProblem,
  type LineGap,
  type OpenClaim,
  type RefusedClaim,
} from './capture';
import { refusedWhy, StandingLabel } from './claim-list';
import { totalOf, type ClaimStanding } from './claims';

/** The office takes no more in one claim (`EXPENSE_CLAIM_MAX_LINES`). */
const MOST_SPENDS = 30;

const PROBLEMS: Record<DraftProblem, MessageKey> = {
  noLines: 'expenses.problems.noLines',
  receiptMissing: 'expenses.problems.receiptMissing',
  amountInvalid: 'expenses.problems.detailsMissing',
  detailsMissing: 'expenses.problems.detailsMissing',
};

const MISSING: Record<LineGap, MessageKey> = {
  amount: 'expenses.missing.amount',
  receipt: 'expenses.missing.receipt',
  category: 'expenses.missing.category',
  description: 'expenses.missing.description',
  day: 'expenses.missing.day',
};

/** A spend by what it was for, or by its place in the claim until that is chosen. */
export const spendName = (line: DraftLine, index: number): string =>
  line.category === null
    ? t('expenses.lineHeading', { number: index + 1 })
    : t(`expenses.categories.${line.category}`);

/** The one thing to do first: what a claim that has spends still lacks, and on which. */
function missingWords(
  lines: readonly DraftLine[],
  today: string,
): { title: string; detail: string } | undefined {
  const problem = draftProblem({ lines }, true, today);
  if (problem === undefined || problem === 'noLines') return undefined;
  const lacking = lines
    .map((line, index) => ({ gaps: lineGaps(line, today), name: spendName(line, index) }))
    .filter(({ gaps }) => gaps.length > 0);
  const spends = lacking.map(({ name }) => t('expenses.quoted', { name })).join(', ');
  const count = lacking.length;
  return problem === 'receiptMissing'
    ? { title: t('expenses.receiptsLeft', { count }), detail: t('expenses.addTo', { spends }) }
    : { title: t('expenses.spendsLeft', { count }), detail: t('expenses.openThem', { spends }) };
}

/** One claim: the company that pays, its spends with what each still lacks, and their total. */
export function ClaimPage({
  claim,
  at,
  standing,
  refused,
  onGiveUp,
  today,
  companies,
  placeName,
  notKept,
  sending,
  onCompany,
  onSpend,
  onAdd,
  onSend,
  onBack,
}: {
  claim: OpenClaim;
  at: number;
  standing: ClaimStanding;
  /** What the office refused, on a claim opened again from Changes to check. */
  refused: RefusedClaim | undefined;
  /** Gives up what is on this phone of a refused claim, once the person has said so. */
  onGiveUp: () => void;
  /** Today by the office's clock, `2026-12-23`: a spend of a later day is not complete. */
  today: string;
  companies: readonly { entityId: number; name: string }[];
  /** A job's place in a word, for a spend made for it. */
  placeName: (projectId: string) => string;
  /** The phone could not keep it: what to say. */
  notKept: string | undefined;
  sending: boolean;
  onCompany: (entityId: number) => void;
  onSpend: (lineId: string) => void;
  onAdd: () => void;
  onSend: () => void;
  onBack: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const { lines, entityId } = claim;
  const several = companies.length > 1;
  // The receipts are filed under the claim's company as they are taken, so it stays with them.
  const choosing = several && !claim.known && lines.every((l) => l.receiptFileId === null);
  const company = companies.find((c) => c.entityId === entityId)?.name;
  const problem = draftProblem(claim, true, today);
  const missing = missingWords(lines, today);
  const first = lines.length === 0;
  const add = (
    <Button
      variant={first ? 'primary' : 'secondary'}
      label={t('expenses.addLine')}
      missing={
        entityId === null
          ? t('expenses.companyFirst')
          : lines.length >= MOST_SPENDS
            ? t('expenses.fullClaim', { count: MOST_SPENDS })
            : undefined
      }
      onPress={onAdd}
    />
  );
  const more = (
    <More
      title={t('expenses.moreForClaim')}
      items={[
        {
          key: 'giveUp',
          label: t(claim.known ? 'expenses.giveUpChange' : 'expenses.giveUpClaim'),
          icon: 'wentWrong',
          serious: true,
          onPress: () => {
            setAsking(true);
          },
        },
      ]}
    />
  );
  return (
    <>
      <Page
        title={t('expenses.claimOf', { day: dayOf(at) })}
        sub={t('expenses.keptAsTyped')}
        badge={<StandingLabel standing={standing} />}
        back={{ label: t('expenses.title'), name: t('expenses.backToAll'), onPress: onBack }}
        actions={
          first ? (
            <Actions main={add} {...(refused === undefined ? {} : { more })} />
          ) : (
            <Actions
              {...(refused === undefined ? {} : { more })}
              other={add}
              main={
                <Button
                  label={t('expenses.send')}
                  pending={sending}
                  missing={problem === undefined ? undefined : t(PROBLEMS[problem])}
                  onPress={onSend}
                />
              }
            />
          )
        }
      >
        {notKept === undefined ? null : <Notice>{notKept}</Notice>}
        {refused === undefined ? null : (
          <Band tone="others" title={t('expenses.refusedTitle')} detail={t(refusedWhy(refused))} />
        )}
        {missing === undefined ? null : <Band tone="others" {...missing} />}
        {choosing ? (
          <ChoiceGroup label={t('expenses.whichCompany')}>
            {companies.map((c) => (
              <Choice
                key={c.entityId}
                label={c.name}
                selected={c.entityId === entityId}
                onPress={() => {
                  onCompany(c.entityId);
                }}
              />
            ))}
          </ChoiceGroup>
        ) : company === undefined ? null : (
          <View className="gap-1">
            <Facts>
              <Fact label={t('expenses.company')}>{company}</Fact>
            </Facts>
            {several && !claim.known ? <Body muted>{t('expenses.companyKept')}</Body> : null}
          </View>
        )}
        {first ? (
          <Body muted>{t('expenses.noLines')}</Body>
        ) : (
          <Section title={t('expenses.spendsTitle')}>
            <Rows label={t('expenses.spendsTitle')}>
              {lines.map((line, index) => (
                <SpendRow
                  key={line.id}
                  line={line}
                  today={today}
                  name={spendName(line, index)}
                  place={
                    line.projectId === null ? t('expenses.officeSpend') : placeName(line.projectId)
                  }
                  onPress={() => {
                    onSpend(line.id);
                  }}
                />
              ))}
            </Rows>
            <View accessible className="flex-row items-start justify-between gap-4">
              <Text className="shrink text-body-phone font-semibold text-text">
                {t('expenses.total')}
              </Text>
              <Text
                className="text-body-phone font-semibold text-text"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {t('expenses.rupees', { amount: rupees(totalOf(lines)) })}
              </Text>
            </View>
          </Section>
        )}
      </Page>
      <AskGiveUpClaim
        open={asking}
        atOffice={claim.known}
        spends={lines.length}
        total={totalOf(lines)}
        onConfirm={() => {
          setAsking(false);
          onGiveUp();
        }}
        onClose={() => {
          setAsking(false);
        }}
      />
    </>
  );
}

/** The question before a refused claim is given up: what goes from the phone, and what stays. */
export function AskGiveUpClaim({
  open,
  atOffice,
  spends,
  total,
  onConfirm,
  onClose,
}: {
  open: boolean;
  /** The office has the claim, and only a change of it goes. */
  atOffice: boolean;
  spends: number;
  total: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Question
      open={open}
      title={t(atOffice ? 'expenses.askGiveUpChange' : 'expenses.askGiveUpClaim')}
      detail={
        atOffice
          ? t('expenses.askGiveUpChangeWhy')
          : t('expenses.askGiveUpClaimWhy', { count: spends, amount: rupees(total) })
      }
      confirmLabel={t('expenses.giveUpClaimYes')}
      keepLabel={t('expenses.removeNo')}
      serious
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

/** The side of a receipt's picture in its row. */
const THUMB = 44;

function SpendRow({
  line,
  today,
  name,
  place,
  onPress,
}: {
  line: DraftLine;
  today: string;
  name: string;
  place: string;
  onPress: () => void;
}) {
  const { stacked } = useTextSize();
  const amount = moneyText(line.amount);
  const total = amount === undefined ? undefined : t('expenses.rupees', { amount: rupees(amount) });
  const day = dayTyped(line.spentOn);
  const detail = [place, day === undefined ? undefined : dayOf(`${day}T06:30:00.000Z`)]
    .filter((v) => v !== undefined)
    .join(', ');
  const gaps = lineGaps(line, today).map((gap) => t(MISSING[gap]));
  const missing =
    gaps.length === 0 ? undefined : t('expenses.stillMissing', { what: gaps.join(', ') });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, detail, total, missing].filter((v) => v !== undefined).join(', ')}
      onPress={onPress}
      className="min-h-control flex-row items-center gap-3 border-b border-border py-3 active:bg-surface-2"
    >
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className={`items-center justify-center overflow-hidden rounded-md border ${
          line.receiptFileId === null ? 'border-dashed border-danger' : 'border-border bg-surface-2'
        }`}
        style={{ width: THUMB, height: THUMB }}
      >
        {line.receiptFileId === null ? (
          <Icon name="photo" color="danger" size={16} />
        ) : (
          <Receipt photoId={line.receiptFileId} />
        )}
      </View>
      <View className="flex-1">
        <View className={stacked ? '' : 'flex-row items-start justify-between gap-3'}>
          <Text className="shrink text-body-phone font-medium text-text">{name}</Text>
          {total === undefined ? null : (
            <Text
              className="shrink-0 text-body-phone font-semibold text-text"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {total}
            </Text>
          )}
        </View>
        <Text className="text-body-phone text-text-muted">{detail}</Text>
        {missing === undefined ? null : (
          <Text className="text-body-phone text-danger">{missing}</Text>
        )}
      </View>
      <Icon name="open" color="text-subtle" size={16} />
    </Pressable>
  );
}

function Receipt({ photoId }: { photoId: string }) {
  return <Picture photo={usePhoto(photoId)} label={t('expenses.receipt')} fit="cover" />;
}

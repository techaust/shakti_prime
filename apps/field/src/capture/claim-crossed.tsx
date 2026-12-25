import { useState } from 'react';
import { Text, View } from 'react-native';
import { Actions, Band, Button, Fact, Facts, Page, Question, Section } from '../components/ui';
import { dayOf } from '../dates';
import { t } from '../i18n';
import { moneyText, rupees, type DraftLine } from './capture';
import { StandingLabel } from './claim-list';
import { spendName } from './claim-page';
import { totalOf, type ClaimStanding } from './claims';

/**
 * A claim that was sent from elsewhere without what is typed of it here: the two side by side, so
 * that neither is lost unseen. The office's stands; the spends it does not have can go in a claim of
 * their own, or what was typed is given up, on the person's word.
 */
export function ClaimCrossed({
  at,
  standing,
  mine,
  office,
  left,
  onNewClaim,
  onGiveUp,
  onBack,
}: {
  at: number;
  standing: ClaimStanding;
  mine: readonly DraftLine[];
  office: readonly DraftLine[];
  /** How many of the spends typed here the office does not have. */
  left: number;
  onNewClaim: () => void;
  onGiveUp: () => void;
  onBack: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const giveUp = (
    <Button
      variant="secondary"
      label={t('expenses.giveUp')}
      onPress={() => {
        setAsking(true);
      }}
    />
  );
  return (
    <>
      <Page
        title={t('expenses.claimOf', { day: dayOf(at) })}
        badge={<StandingLabel standing={standing} />}
        back={{ label: t('expenses.title'), name: t('expenses.backToAll'), onPress: onBack }}
        actions={
          left === 0 ? (
            <Actions main={giveUp} />
          ) : (
            <Actions
              main={<Button label={t('expenses.newWithMine')} onPress={onNewClaim} />}
              other={giveUp}
            />
          )
        }
      >
        <Band tone="others" title={t('expenses.crossedTitle')} detail={t('expenses.crossedWhy')} />
        <Side title={t('expenses.typedHere')} lines={mine} />
        <Side title={t('expenses.atOffice')} lines={office} />
      </Page>
      <Question
        open={asking}
        title={t('expenses.askGiveUp')}
        detail={t('expenses.askGiveUpWhy')}
        confirmLabel={t('expenses.giveUpYes')}
        keepLabel={t('expenses.removeNo')}
        serious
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

function Side({ title, lines }: { title: string; lines: readonly DraftLine[] }) {
  return (
    <Section title={title}>
      <Facts>
        {lines.map((line, index) => {
          const amount = moneyText(line.amount);
          return (
            <Fact
              key={line.id}
              label={line.description.trim() === '' ? spendName(line, index) : line.description}
            >
              {amount === undefined
                ? t('expenses.noAmount')
                : t('expenses.rupees', { amount: rupees(amount) })}
            </Fact>
          );
        })}
      </Facts>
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
  );
}

import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  Actions,
  Button,
  Choice,
  ChoiceGroup,
  Field,
  More,
  Notice,
  Page,
  Question,
  usePageScroll,
  type Part,
} from '../components/ui';
import { useTextSize } from '../components/text-size';
import { dayKey } from '../dates';
import { t } from '../i18n';
import { commaWords } from '../typed-number';
import { PhotoTiles } from '../uploads/photo-tiles';
import { useRemovePhoto } from '../uploads/remove-photo';
import {
  dayTyped,
  EXPENSE_CATEGORIES,
  lineGaps,
  moneyText,
  rupees,
  type DraftLine,
  type LineGap,
} from './capture';

/** A job a spend can be for. */
export interface SpendJob {
  id: string;
  label: string;
  /** Its number, which tells two jobs of one customer apart. */
  number: string;
}

const LONGEST_DESCRIPTION = 200;
/** What a spend can be kept without for now: the claim says that its receipt is missing. */
const LATER: ReadonlySet<LineGap> = new Set(['receipt']);

/**
 * One spend of a claim: its amount and its receipt first, then what it was, its day and its job.
 * All of it is on the phone as it is typed; Save says what is missing before it goes back.
 */
export function SpendPage({
  line,
  number,
  claimName,
  jobs,
  now,
  notKept,
  onChange,
  onPhotograph,
  onRemoveReceipt,
  onRemove,
  onBack,
}: {
  line: DraftLine;
  number: number;
  claimName: string;
  jobs: readonly SpendJob[];
  now: Date;
  notKept: string | undefined;
  onChange: (patch: Partial<DraftLine>) => void;
  onPhotograph: () => void;
  onRemoveReceipt: (photoId: string) => void;
  onRemove: () => void;
  onBack: () => void;
}) {
  const { stacked } = useTextSize();
  const scroll = usePageScroll();
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [parts] = useState(() => new Map<LineGap, Part | null>());
  const removing = useRemovePhoto();
  const gaps = lineGaps(line, dayKey(now)).filter((gap) => !LATER.has(gap));
  // A day still to come is wrong as it stands; what is empty is asked for on Save.
  const toCome = dayTyped(line.spentOn) !== undefined && gaps.includes('day');
  const wrong = (gap: LineGap) =>
    gap === 'day' && toCome
      ? t('expenses.wrong.dayToCome')
      : tried && gaps.includes(gap)
        ? ((gap === 'amount' ? commaWords(line.amount) : undefined) ??
          t(`expenses.wrong.${gap as Exclude<LineGap, 'receipt'>}`))
        : undefined;
  const at = (gap: LineGap) => (part: Part | null) => {
    parts.set(gap, part);
  };
  const photo = line.receiptFileId;
  const amount = moneyText(line.amount);
  const categories = EXPENSE_CATEGORIES.map((category) => (
    <View key={category} className={stacked ? '' : 'flex-1'}>
      <Choice
        label={t(`expenses.categories.${category}`)}
        selected={line.category === category}
        onPress={() => {
          onChange({ category });
        }}
      />
    </View>
  ));
  return (
    <>
      <Page
        title={t('expenses.lineHeading', { number })}
        back={{ label: claimName, name: t('expenses.backToClaim'), onPress: onBack }}
        scroll={scroll}
        actions={
          <Actions
            main={
              <Button
                label={t('expenses.saveSpend')}
                onPress={() => {
                  const [first] = gaps;
                  setTried(true);
                  if (first === undefined) onBack();
                  else scroll.goTo(parts.get(first));
                }}
              />
            }
            more={
              <More
                title={t('expenses.moreForSpend')}
                items={[
                  {
                    key: 'remove',
                    label: t('expenses.removeLine'),
                    icon: 'wentWrong',
                    serious: true,
                    onPress: () => {
                      setAsking(true);
                    },
                  },
                ]}
              />
            }
          />
        }
      >
        {notKept === undefined ? null : <Notice>{notKept}</Notice>}
        <View ref={at('amount')}>
          <Field
            label={t('expenses.amount')}
            before={t('expenses.rupeeSign')}
            hint={t('expenses.amountHint')}
            error={wrong('amount')}
            keyboardType="decimal-pad"
            value={line.amount}
            onChangeText={(typed) => {
              onChange({ amount: typed });
            }}
          />
        </View>
        <View className="gap-2">
          <Text className="text-body-phone font-medium text-text">{t('expenses.receipt')}</Text>
          <PhotoTiles
            now={now}
            photos={
              photo === null
                ? []
                : [
                    {
                      photoId: photo,
                      name: t('expenses.receiptPhoto'),
                      onRemove: () => {
                        removing.ask(() => {
                          onRemoveReceipt(photo);
                        });
                      },
                    },
                  ]
            }
            add={
              photo === null
                ? { label: t('expenses.photograph'), onPress: onPhotograph }
                : undefined
            }
          />
        </View>
        <View ref={at('category')}>
          <ChoiceGroup label={t('expenses.category')} error={wrong('category')}>
            {stacked ? (
              categories
            ) : (
              <>
                <View className="flex-row items-stretch gap-2">{categories.slice(0, 2)}</View>
                <View className="flex-row items-stretch gap-2">{categories.slice(2)}</View>
              </>
            )}
          </ChoiceGroup>
        </View>
        <View ref={at('description')}>
          <Field
            label={t('expenses.description')}
            error={wrong('description')}
            maxLength={LONGEST_DESCRIPTION}
            value={line.description}
            onChangeText={(description) => {
              onChange({ description });
            }}
          />
        </View>
        <View ref={at('day')}>
          <Field
            label={t('expenses.spentOn')}
            hint={t('expenses.spentOnHint')}
            error={wrong('day')}
            keyboardType="numbers-and-punctuation"
            value={line.spentOn}
            onChangeText={(spentOn) => {
              onChange({ spentOn });
            }}
          />
        </View>
        <ChoiceGroup label={t('expenses.for')}>
          {jobs.map(({ id, label, number: projectNo }) => (
            <Choice
              key={id}
              label={label}
              number={projectNo}
              selected={line.projectId === id}
              onPress={() => {
                onChange({ projectId: id });
              }}
            />
          ))}
          <Choice
            label={t('expenses.overhead')}
            selected={line.projectId === null}
            onPress={() => {
              onChange({ projectId: null });
            }}
          />
        </ChoiceGroup>
      </Page>
      {removing.question}
      <Question
        open={asking}
        serious
        title={t('expenses.askRemove')}
        detail={
          amount === undefined || line.description.trim() === ''
            ? t('expenses.askRemovePlain')
            : t('expenses.askRemoveWhy', {
                amount: rupees(amount),
                what: line.description.trim(),
              })
        }
        confirmLabel={t('expenses.removeYes')}
        keepLabel={t('expenses.removeNo')}
        onConfirm={() => {
          setAsking(false);
          onRemove();
        }}
        onClose={() => {
          setAsking(false);
        }}
      />
    </>
  );
}

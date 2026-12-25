import type {
  PlaybookDirectiveAsRead,
  PlaybookDirectiveDto,
  PlaybookOtherDto,
  PlaybookPairAsRead,
  PlaybookWordsAsRead,
} from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import type { AsReadWords } from '../screens/use-as-read';

// What a person has read of a rule when they approve, change or retire it, and how the notice of a
// colleague's change shows it: each fact whole, so the next press agrees to what stands there.

/** The words of a rule as its page showed them. */
export const wordsRead = (rule: PlaybookWordsAsRead): PlaybookWordsAsRead => ({
  type: rule.type,
  audience: rule.audience,
  title: rule.title,
  text: rule.text,
});

/** Whether it was in force: retiring a draft is another thing than retiring a rule. */
export const stateRead = (rule: PlaybookDirectiveDto): Pick<PlaybookDirectiveAsRead, 'state'> => ({
  state: rule.state,
});

/** A draft and the approved rule beside it, as whoever settles their clash read them. */
export const pairRead = (
  rule: PlaybookDirectiveDto,
  other: PlaybookOtherDto,
): PlaybookPairAsRead => ({
  ...wordsRead(rule),
  otherType: other.type,
  otherAudience: other.audience,
  otherTitle: other.title,
  otherText: other.text,
  otherState: other.state,
});

/** How each fact of a pair is named and shown: the draft's own, then the approved rule's. */
export function usePairWords(): AsReadWords<PlaybookPairAsRead> {
  const words = useRuleWords();
  const t = useTranslations('playbook.form');
  const { title, text, type, audience, state } = words;
  return {
    title,
    text,
    type,
    audience,
    otherTitle: { ...title, label: t('otherTitle') },
    otherText: { ...text, label: t('otherText') },
    otherType: { ...type, label: t('otherType') },
    otherAudience: { ...audience, label: t('otherAudience') },
    otherState: { ...state, label: t('otherState') },
  };
}

/** How each fact of a rule is named and shown. */
export function useRuleWords(): AsReadWords<PlaybookDirectiveAsRead> {
  const t = useTranslations('playbook');
  return {
    title: { label: t('form.titleLabel'), show: (title) => <bdi>{title}</bdi> },
    text: {
      label: t('form.textLabel'),
      show: (text) => <span className="break-words whitespace-pre-line">{text}</span>,
    },
    type: { label: t('form.typeLabel'), show: (type) => t(`type.${type}`) },
    audience: { label: t('form.audienceLabel'), show: (who) => t(`audience.${who}`) },
    state: { label: t('form.stateLabel'), show: (state) => t(`state.${state}`) },
  };
}

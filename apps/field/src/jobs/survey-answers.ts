import { PumpSizingInputs, RooftopSizingInputs } from '@shakti/contracts';
import { SURVEY_CHOICES, surveyAnswer, type SurveyDraft } from '../capture/draft-kinds';
import { t, type MessageKey } from '../i18n';
import { commaWords } from '../typed-number';
import type { LocalSurvey } from './job-records';

/** The fields of each kind that a survey answers before it is submitted (`SURVEY_FIELDS`). */
export const SURVEY_FIELDS = {
  pump: [
    'pumpType',
    'drive',
    'pipeMaterial',
    'staticLevelM',
    'drawdownM',
    'deliveryHeightM',
    'pipeLengthM',
    'pipeInnerDiameterMm',
    'flowLph',
  ],
  rooftop: ['monthlyUnitsKwh', 'roofAreaSqm', 'sanctionedLoadKw'],
} as const;

/** The survey as the person fills it: the depths first, beside their picture, then the rest. */
export const SURVEY_PAGE = {
  pump: {
    depths: ['staticLevelM', 'drawdownM', 'deliveryHeightM'],
    rest: ['pumpType', 'drive', 'pipeMaterial', 'pipeLengthM', 'pipeInnerDiameterMm', 'flowLph'],
  },
  rooftop: { depths: [], rest: SURVEY_FIELDS.rooftop },
} as const satisfies Record<LocalSurvey['kind'], Record<'depths' | 'rest', readonly string[]>>;

const NOTHING: SurveyDraft = {};

/** The longest remarks a survey takes (`SURVEY_REMARKS_MAX`). */
export const REMARKS_MAX = 1000;

const LIMITS = { ...PumpSizingInputs.shape, ...RooftopSizingInputs.shape } as Record<
  string,
  { safeParse: (value: unknown) => { success: boolean }; minValue?: number; maxValue?: number }
>;

export const surveyLabel = (field: string): string => t(`survey.fields.${field}` as MessageKey);

/** What a number is counted in, in the box after it; nothing for a choice and for the remarks. */
export function surveyUnit(field: string): string | undefined {
  const key = `survey.units.${field}`;
  const words = t(key as MessageKey);
  return words === key ? undefined : words;
}

/** What a field shows: as typed on this phone, else as saved. */
export function surveyShown(survey: LocalSurvey, typed: SurveyDraft, field: string): string {
  const now = typed[field];
  if (now !== undefined) return now.text;
  const answer = survey.answers[field];
  return typeof answer === 'string' || typeof answer === 'number' ? String(answer) : '';
}

/** An answer to be read, with what it is counted in, or that there is none. */
export function surveyWords(field: string, text: string): string {
  if (text === '') return t('survey.notAnswered');
  if (SURVEY_CHOICES[field] !== undefined) {
    return t(`survey.choices.${field}.${text}` as MessageKey);
  }
  const value = Number(text);
  return [Number.isFinite(value) ? amount(value) : text, surveyUnit(field)]
    .filter((part) => part !== undefined)
    .join(' ');
}

const amount = (value: number) => value.toLocaleString('en-IN');

/**
 * What is wrong with what is typed, or undefined: no number in a number's box, or one the survey
 * does not take, by the office's own limits. An empty box is missing, not wrong.
 */
export function surveyProblem(field: string, text: string): string | undefined {
  if (text.trim() === '' || SURVEY_CHOICES[field] !== undefined || field === 'remarks') {
    return undefined;
  }
  const value = surveyAnswer(field, text);
  if (typeof value !== 'number') return commaWords(text) ?? t('survey.notNumber');
  const limit = LIMITS[field];
  if (limit === undefined || limit.safeParse(value).success) return undefined;
  if (limit.maxValue !== undefined && value > limit.maxValue) {
    return t('survey.tooMuch', { max: amount(limit.maxValue) });
  }
  return value <= 0 && field === 'flowLph'
    ? t('survey.aboveZero')
    : t('survey.tooLittle', { min: amount(limit.minValue ?? 0) });
}

/** What an empty box asks for, once the survey is to be submitted. */
export const surveyMissing = (field: string): string =>
  t(
    SURVEY_CHOICES[field] === undefined
      ? (`survey.ask.${field}` as MessageKey)
      : 'survey.ask.choice',
  );

/** The fields that still hold the survey back: empty, or with what is typed not taken. */
export function surveyLeft(survey: LocalSurvey, typed: SurveyDraft): string[] {
  return SURVEY_FIELDS[survey.kind].filter((field) => {
    const text = surveyShown(survey, typed, field);
    return text.trim() === '' || surveyProblem(field, text) !== undefined;
  });
}

/**
 * What is typed that the survey takes as it is, by field; the rest stays typed on the phone. A box
 * the person emptied is null, which empties the answer at the office; one that had no answer to
 * empty has nothing to send.
 */
export function surveyReady(survey: LocalSurvey, typed: SurveyDraft): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(typed).flatMap(([field, { text }]): [string, unknown][] => {
      if (text.trim() === '') {
        return surveyShown(survey, NOTHING, field) === '' ? [] : [[field, null]];
      }
      const answer = surveyAnswer(field, text);
      return answer === undefined || surveyProblem(field, text) !== undefined
        ? []
        : [[field, answer]];
    }),
  );
}

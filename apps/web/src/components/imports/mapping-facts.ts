'use client';

import type { ImportField, ImportMapping, LeadSourceDto } from '@shakti/contracts';
import type { ChangedFact } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import type { DefaultableField, MappingDraft } from '../../screens/import-wizard';
import { ACCOUNT_TYPES, CUSTOMER_LANGUAGES, SITE_TYPES } from '../../screens/lead-form';

export interface PipelineChoice {
  key: string;
  name: string;
}

/** The names of what a company sells and where its leads come from, which only a read gives. */
export interface RowNames {
  pipelines: readonly PipelineChoice[];
  sources: readonly LeadSourceDto[];
}

/** What may be chosen for every row that leaves a detail empty, each in its words. */
export function useRowChoices({
  pipelines,
  sources,
}: RowNames): (field: DefaultableField) => { value: string; label: string }[] {
  const leads = useTranslations('leads');
  return (field) => {
    switch (field) {
      case 'pipelineKey':
        return pipelines.map((p) => ({ value: p.key, label: p.name }));
      case 'accountType':
        return ACCOUNT_TYPES.map((v) => ({ value: v, label: leads(`accountType.${v}`) }));
      case 'preferredLanguage':
        return CUSTOMER_LANGUAGES.map((v) => ({ value: v, label: leads(`language.${v}`) }));
      case 'siteType':
        return SITE_TYPES.map((v) => ({ value: v, label: leads(`siteType.${v}`) }));
      case 'sourceCode':
        return sources.map((s) => ({ value: s.code, label: s.name }));
    }
  };
}

/** How the columns are matched, as an import has it or as its page showed it; null while neither is. */
type Matching = ImportMapping | MappingDraft | null;

/**
 * What a colleague changed in how an import's columns are matched: each detail that another column
 * fills now, or another choice for every row, as this person had it and as it is.
 */
export function useMappingFacts(names: RowNames): (was: Matching, now: Matching) => ChangedFact[] {
  const t = useTranslations('imports.changed');
  const fields = useTranslations('imports.fields');
  const choicesOf = useRowChoices(names);
  const says = (mapping: Matching, field: ImportField): string => {
    const { columns = {}, defaults = {} } = (mapping ?? {}) as {
      columns?: Partial<Record<ImportField, string>>;
      defaults?: Partial<Record<ImportField, string>>;
    };
    const [column, value] = [columns[field], defaults[field]];
    // Only a detail that can be chosen for every row has a choice.
    const name =
      value === undefined
        ? undefined
        : choicesOf(field as DefaultableField).find((c) => c.value === value)?.label;
    return (
      [
        ...(column === undefined ? [] : [t('column', { column })]),
        ...(value === undefined ? [] : [name === undefined ? t('chosen') : t('every', { name })]),
      ].join(' ') || t('nothing')
    );
  };
  return (was, now) => {
    const named = [was, now].flatMap((mapping) => [
      ...Object.keys(mapping?.columns ?? {}),
      ...Object.keys(mapping?.defaults ?? {}),
    ]);
    return ([...new Set(named)] as ImportField[]).flatMap((field) => {
      const values = { was: says(was, field), now: says(now, field) };
      return values.was === values.now ? [] : [{ id: field, label: fields(field), values }];
    });
  };
}

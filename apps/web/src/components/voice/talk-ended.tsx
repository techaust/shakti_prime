'use client';

import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import type { SourceReader } from '../../screens/ask';
import { askedIn, type TalkLine, type TalkMode } from '../../screens/talk';
import { TalkSources } from './talk-lines';

/**
 * After a talk: what the person asked, each with the records that answered it, from what the page
 * already holds. Nothing of a talk is stored, so the page says that this goes when it is left.
 */
export function TalkEnded({
  mode,
  lines,
  reader,
  drafted,
}: {
  mode: TalkMode;
  lines: readonly TalkLine[];
  reader: SourceReader;
  /** Teach: a rule was drafted, and stands above. */
  drafted: boolean;
}) {
  const t = useTranslations('voice');
  if (mode === 'teach')
    return drafted ? null : <p className="text-text-muted">{t('ended.noRules')}</p>;
  const asked = askedIn(lines);
  if (asked.length === 0) return <p className="text-text-muted">{t('ended.nothing')}</p>;
  return (
    <Section title={t(mode === 'ask' ? 'ended.asked' : 'ended.said')}>
      <ul className="border-border max-w-form flex flex-col border-t">
        {asked.map((line) => (
          <li key={line.id} className="border-border flex min-w-0 flex-col gap-1 border-b py-2.5">
            <p className="break-words whitespace-pre-line">{line.text}</p>
            {line.sources.length === 0 ? null : (
              <TalkSources sources={line.sources} reader={reader} label={t('live.cards')} />
            )}
          </li>
        ))}
      </ul>
      <p className="text-text-muted">{t('ended.gone')}</p>
    </Section>
  );
}

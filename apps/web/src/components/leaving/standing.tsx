import type { PersonStandingDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { standingLines, type StandingKind, type StandingLinks } from '../../screens/leaving';

/**
 * What still stands in the name of a person who left (docs/03-roadmap-appendix/phase5.md §6.4), on
 * their page in HR and in People: each with how much and where, and the way to hand it over. Nothing
 * where nothing stands; what the reader's rights do not show whole is said, never counted.
 */
export function StandingSection({
  name,
  standing,
  companies,
  links,
  actions = {},
}: {
  name: string;
  standing: PersonStandingDto;
  companies: Readonly<Record<number, string>>;
  links: StandingLinks;
  /** What is done on the page itself, in place of a link. */
  actions?: Partial<Record<StandingKind, ReactNode>>;
}) {
  const t = useTranslations('leaving.standing');
  const { lines, unread } = standingLines(standing, companies);
  if (lines.length === 0) return null;
  return (
    <Section title={t('heading', { name })} note={unread ? t('unread') : undefined}>
      <TodoList label={t('heading', { name })}>
        {lines.map((line) => {
          const href = links[line.kind];
          return (
            <TodoItem
              key={line.kind}
              title={t(`line.${line.kind}`, { count: line.count })}
              detail={line.where}
              action={
                actions[line.kind] ??
                (href === undefined ? undefined : (
                  <Link
                    href={href}
                    className="text-accent-text inline-flex items-center font-medium underline-offset-4 hover:underline"
                  >
                    {t(`link.${line.kind}`)}
                  </Link>
                ))
              }
            />
          );
        })}
      </TodoList>
    </Section>
  );
}

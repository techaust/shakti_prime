import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { LimitBar } from '@shakti/ui/limit-bar';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AskingPreview, BesidePreview, SortedTablePreview } from './asking-preview';
import type { DesignCopy } from './component-gallery';
import { Shelf } from './shelf';
import { PANELS, panelOf, ThemeFrame } from './theme-frame';

/** The rows and the replies of the list beside its chosen item, the same wherever it is drawn. */
const REPLIES = ['chomu', 'bassi', 'ramdev'] as const;

/** Each opened by its own address, as a screen does it, so the browser's Back closes it. */
async function RepliesByAddress({ item }: { item: string | undefined }) {
  const t = await getTranslations('design.parts');
  const open = REPLIES.find((id) => id === item);
  const address = '/design?view=more';
  return (
    <Shelf title={t('beside')}>
      <BesidePreview
        listLabel={t('besideRow.list')}
        list={
          <BesideRows label={t('besideRow.list')}>
            {REPLIES.map((id) => (
              <BesideRow key={id} id={id} chosen={id === open}>
                <Link href={`${address}&reply=${id}`}>
                  <span className="font-medium">{t(`besideRow.${id}`)}</span>
                  <span className="text-text-muted">{t(`besideRow.${id}Asks`)}</span>
                </Link>
              </BesideRow>
            ))}
          </BesideRows>
        }
        chosen={
          open === undefined
            ? null
            : {
                id: open,
                label: t('besideRow.label', { village: t(`besideRow.${open}`) }),
                body: (
                  <>
                    <h4 className="text-h3">{t(`besideRow.${open}`)}</h4>
                    <p className="text-text-muted">{t(`besideRow.${open}Asks`)}</p>
                    <p>{t(`besideRow.${open}Reply`)}</p>
                    <Facts
                      layout="stacked"
                      items={[{ id: 'email', label: t('fact.email'), value: t('fact.emailValue') }]}
                    />
                  </>
                ),
              }
        }
        back={
          <Link href={address}>
            <BackIcon aria-hidden className={ICON_SIZE.inline} />
            {t('besideRow.back')}
          </Link>
        }
        nothing={<p className="text-text-muted">{t('besideRow.nothing')}</p>}
      />
    </Shelf>
  );
}

/** The parts that need no script, in one theme. */
async function LimitsAndFolds({ panel }: { panel: string }) {
  const t = await getTranslations('design.parts');
  return (
    <>
      <Shelf title={t('limits')}>
        <LimitBar
          label={t('limit.credit')}
          text={t('limit.creditText', { of: t('figure.bookValue') })}
          value={[
            { id: 'owes', name: t('limit.owes'), value: 12_456_789, text: t('figure.dueValue') },
            { id: 'since', name: t('limit.since'), value: 32_000_000, text: t('limit.sinceText') },
          ]}
          limit={214_000_000}
          overText=""
        />
        <LimitBar
          label={t('limit.travel')}
          text={t('limit.travelText')}
          value={11_200}
          limit={10_000}
          overText={t('limit.travelOver')}
        />
        <LimitBar
          label={t('limit.calls')}
          text={t('limit.callsText')}
          value={12}
          goal={30}
          metText={t('limit.visitsMet')}
        />
        <LimitBar
          label={t('limit.visits')}
          text={t('limit.visitsText')}
          value={9}
          goal={8}
          metText={t('limit.visitsMet')}
        />
      </Shelf>

      <Shelf title={t('folds')}>
        <p>
          <a
            href={`#fold-${panel}`}
            className="text-accent-text font-medium underline underline-offset-4"
          >
            {t('fold.link')}
          </a>
        </p>
        <Fold title={t('fold.rates')} count={t('fold.count')}>
          <ul className="flex flex-col gap-1">
            <li id={`fold-${panel}`} className="scroll-mt-20">
              {t('fold.july')}
            </li>
            <li>{t('fold.april')}</li>
          </ul>
        </Fold>
        <Fold title={t('fold.open')} open>
          <p>{t('fold.openDetail')}</p>
        </Fold>
      </Shelf>
    </>
  );
}

/**
 * The shared parts of docs/08-design-system.md §6 for lists, searching, waiting and limits, in every
 * state and in the four themes. They have a view beside the other parts because one page of all of
 * them is longer on a phone than a browser can picture. `reply` is the open item of the list at a
 * page's width.
 */
export async function MoreView({
  copy: { controls, parts },
  reply,
}: {
  copy: Pick<DesignCopy, 'controls' | 'parts'>;
  reply: string | undefined;
}) {
  const t = await getTranslations('design.parts');
  const copy = {
    ...controls,
    beside: parts.beside,
    besideRow: parts.besideRow,
    fact: parts.fact,
  };
  return (
    <>
      <section aria-labelledby="design-wide" className="flex min-w-0 flex-col gap-6">
        <h2 id="design-wide" className="text-h2 tracking-[-0.01em]">
          {t('wide')}
        </h2>
        <RepliesByAddress item={reply} />
        <Shelf title={controls.sorting}>
          <SortedTablePreview copy={copy} />
        </Shelf>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        {PANELS.map(({ theme, contrast }) => {
          const panel = panelOf(theme, contrast);
          return (
            <ThemeFrame key={panel} theme={theme} contrast={contrast}>
              <LimitsAndFolds panel={panel} />
              <AskingPreview panel={panel} copy={copy} />
            </ThemeFrame>
          );
        })}
      </div>
    </>
  );
}

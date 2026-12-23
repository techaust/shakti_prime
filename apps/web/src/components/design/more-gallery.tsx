import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { LimitBar } from '@shakti/ui/limit-bar';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AskingPreview, BesidePreview } from './asking-preview';
import { CALLER_ORDERS, CallersTable, type CallerOrder } from './callers-table';
import { Shelf } from './shelf';
import { headingOf, PANELS, panelOf, ThemeFrame } from './theme-frame';

/** The rows and the replies of the list beside its chosen item, the same wherever it is drawn. */
const REPLIES = ['chomu', 'bassi', 'ramdev'] as const;

/** What the parts at a page's width keep in the address, as a screen does it. */
interface MoreAddress {
  /** The open item of the list. */
  reply?: (typeof REPLIES)[number] | undefined;
  /** The order of the small table. */
  sort?: CallerOrder | undefined;
}
const addressOf = ({ reply, sort }: MoreAddress) =>
  `/design?view=more${reply === undefined ? '' : `&reply=${reply}`}${sort === undefined ? '' : `&sort=${sort}`}`;

/** Each opened by its own address, so the browser's Back closes it. */
async function RepliesByAddress({ reply: open, sort }: MoreAddress) {
  const t = await getTranslations('design.parts');
  return (
    <Shelf title={t('beside')}>
      <BesidePreview
        listLabel={t('besideRow.list')}
        list={
          <BesideRows label={t('besideRow.list')}>
            {REPLIES.map((id) => (
              <BesideRow key={id} id={id} chosen={id === open}>
                <Link href={addressOf({ reply: id, sort })}>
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
          <Link href={addressOf({ sort })}>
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
          due={18}
          behindText={t('limit.callsBehind')}
        />
        <LimitBar
          label={t('limit.visits')}
          text={t('limit.visitsText')}
          value={9}
          goal={8}
          metText={t('limit.visitsMet')}
          due={6}
        />
        <p className="text-text-muted">{t('limit.mark')}</p>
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
 * them is longer on a phone than a browser can picture.
 */
export async function MoreView({
  ...asked
}: {
  /** As the address has them, which may be anything. */
  reply: string | undefined;
  sort: string | undefined;
}) {
  const reply = REPLIES.find((id) => id === asked.reply);
  const sort = CALLER_ORDERS.find((order) => order === asked.sort);
  const design = await getTranslations('design');
  const t = await getTranslations('design.parts');
  return (
    <>
      <section aria-labelledby="design-wide" className="flex min-w-0 flex-col gap-6">
        <h2 id="design-wide" className="text-h2 tracking-[-0.01em]">
          {t('wide')}
        </h2>
        <RepliesByAddress reply={reply} sort={sort} />
        <Shelf title={design('controls.sorting')}>
          <CallersTable
            order={sort ?? 'late-desc'}
            by={(next) => <Link href={addressOf({ reply, sort: next })} scroll={false} />}
          />
        </Shelf>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        {PANELS.map(({ theme, contrast }) => {
          const panel = panelOf(theme, contrast);
          return (
            <ThemeFrame key={panel} theme={theme} contrast={contrast}>
              <LimitsAndFolds panel={panel} />
              <AskingPreview panel={panel} theme={design(headingOf(theme, contrast))} />
            </ThemeFrame>
          );
        })}
      </div>
    </>
  );
}

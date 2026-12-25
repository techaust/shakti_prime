import {
  chartColors,
  colorsFor,
  contrastRatio,
  resolve,
  scale,
  shadows,
  type AliasToken,
  type Contrast,
  type Theme,
} from '@shakti/tokens';
import { Button } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getMessages, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ComponentGallery, type DesignCopy } from '../../../components/design/component-gallery';
import { contrastRows } from '../../../design/contrast-pairs';
import { BoardPreview } from '../../../components/design/pattern-previews';
import { FormPreview } from '../../../components/design/form-preview';
import { MoreView } from '../../../components/design/more-gallery';
import { PartsView } from '../../../components/design/parts-view';
import { RowsView } from '../../../components/design/rows-gallery';
import { PrintPreview } from '../../../components/design/print-preview';
import { menuIconsHref } from '../../../components/shell/menu-icons';
import { shellNav } from '../../../components/shell/nav-entries';
import type { ShellNavEntry } from '../../../components/shell/nav-entry';
import { PANELS, ThemeFrame } from '../../../components/design/theme-frame';
import { DrawnFor } from '../../../components/shell/drawn-for';
import { Page } from '../../../components/shell/page';
import { PageMore } from '../../../components/shell/page-more';
import { screenAccess, screenTitle } from '../../../screens/access';
import { spikeLabels, spikeQuote } from '../../../print/fixtures/spike-documents';
import { renderLabelsHtml } from '../../../print/label-template';
import { renderQuote } from '../../../print/quote-template';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('design');
  return screenTitle(undefined, t('title'));
}

/** The views beside the tokens, each by its address: `?view=parts`. */
const VIEWS = ['parts', 'more', 'rows', 'form'] as const;

const TYPE_ROLES = [
  'display',
  'figure',
  'h1',
  'h2',
  'question',
  'h3',
  'body',
  'body-dense',
  'body-phone',
  'caption',
  'numeric',
] as const;
const STAGES = [
  'stage-new',
  'stage-contacted',
  'stage-qualified',
  'stage-quoted',
  'stage-won',
  'stage-lost',
] as const satisfies readonly AliasToken[];
/** The status scales of docs/08-design-system.md §2.4 other than the lead stages, each with its meaning. */
const ALIAS_GROUPS = [
  { group: 'sla', names: ['sla-ok', 'sla-warn', 'sla-breach'] },
  { group: 'stock', names: ['stock-healthy', 'stock-low', 'stock-out', 'stock-reserved'] },
  { group: 'auto', names: ['auto-suggest', 'auto-approve', 'auto-automatic'] },
] as const;
const ENTITY_DOTS = ['entity-1', 'entity-2', 'entity-3', 'entity-4'] as const;
const SPACES = Object.entries(scale.space);
const RADII = Object.entries(scale.radius);
const MOTIONS = Object.entries(scale.motion);

/**
 * Every token and every `@shakti/ui` component in light and dark side by side, and again in the
 * high-contrast variants (docs/08-design-system.md §2.1, §8, §10), for the design review: each colour with its
 * contrast on a card, the status scales, type sizes, spacing, corners, shadows, motion and focus,
 * the §2.5 contrast pairs, the kanban column and card, and the print preview, which is light only.
 * `?view=parts` and `?view=more` show the shared parts of §6 instead (`parts-view.tsx`,
 * `more-gallery.tsx`), `?view=rows` a list's rows on a phone (`rows-gallery.tsx`), and `?view=form` the page of a form (`form-preview.tsx`).
 */
export default async function DesignPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal } = await screenAccess();
  const t = await getTranslations('design');
  const copy: DesignCopy = (await getMessages()).design;
  const { view, reply, sort } = await searchParams;
  const one = (value: typeof reply) => (typeof value === 'string' ? value : undefined);
  const shown = VIEWS.find((known) => known === view) ?? 'tokens';
  const screens = shellNav(principal.permissions);
  const tabs = (
    <PageTabs label={t('views')}>
      <PageTab current={shown === 'tokens'} asChild>
        <Link href="/design">{t('viewTokens')}</Link>
      </PageTab>
      <PageTab current={shown === 'parts'} asChild>
        <Link href="/design?view=parts">{t('viewParts')}</Link>
      </PageTab>
      <PageTab current={shown === 'more'} asChild>
        <Link href="/design?view=more">{t('viewMore')}</Link>
      </PageTab>
      <PageTab current={shown === 'rows'} asChild>
        <Link href="/design?view=rows">{t('viewRows')}</Link>
      </PageTab>
      <PageTab current={shown === 'form'} asChild>
        <Link href="/design?view=form">{t('viewForm')}</Link>
      </PageTab>
    </PageTabs>
  );
  if (shown === 'form')
    return (
      <DrawnFor>
        <FormPreview tabs={tabs} />
      </DrawnFor>
    );
  if (shown === 'rows') {
    // With everything a page's header can hold, but the tabs of its own.
    return (
      <Page
        title={t('title')}
        description={t('rows.intro')}
        back={{ href: '/design?view=parts', label: t('form.back') }}
        primary={
          <Button asChild>
            <Link href="/design?view=form">{t('rows.openForm')}</Link>
          </Button>
        }
        more={
          <PageMore
            label={t('rows.moreName')}
            items={[{ id: 'more', label: t('viewMore'), href: '/design?view=more' }]}
          />
        }
        tabs={tabs}
      >
        <RowsView />
      </Page>
    );
  }
  if (shown !== 'tokens') {
    return (
      <Page title={t('title')} description={t('parts.intro')}>
        {tabs}
        {shown === 'parts' ? (
          <PartsView copy={copy.controls} />
        ) : (
          <MoreView reply={one(reply)} sort={one(sort)} />
        )}
      </Page>
    );
  }
  // The print spike's quotation lines and label, rendered by the real templates, with no invented
  // person, phone number or company identifier (docs/08-design-system.md §11.1 rule 3): the customer is a place,
  // and company details the workshop has not supplied read as not recorded. The screen's own font
  // stands in for the embedded one (the page may load fonts only from the app).
  const fill = copy.printFill;
  const spike = spikeQuote();
  const quote = {
    ...spike,
    company: {
      ...spike.company,
      addressLines: [fill.companyPlace],
      gstin: fill.notRecorded,
      bank: null,
    },
    customer: {
      name: fill.customer,
      addressLines: [fill.customerAddress],
      placeOfSupply: spike.customer.placeOfSupply,
    },
    terms: [fill.terms],
    preparedBy: fill.preparedBy,
  };
  const [quoteDoc, labelHtml] = await Promise.all([
    renderQuote(quote, { fonts: 'viewer' }),
    renderLabelsHtml(spikeLabels(1), '100x50', { fonts: 'viewer' }),
  ]);
  const card = { customerName: fill.customer, village: fill.cardDetail, ownerName: fill.cardOwner };
  return (
    <Page title={t('title')} description={t('intro')}>
      {tabs}
      <div className="grid gap-6 xl:grid-cols-2">
        {PANELS.map(({ theme, contrast }) => (
          <ThemePanel
            key={`${theme}-${contrast}`}
            theme={theme}
            contrast={contrast}
            copy={copy}
            screens={screens}
            card={card}
          />
        ))}
      </div>
      <PrintPreview copy={copy} quoteHtml={quoteDoc.html} labelHtml={labelHtml} />
    </Page>
  );
}

async function ThemePanel({
  theme,
  contrast,
  copy,
  screens,
  card,
}: {
  theme: Theme;
  contrast: Contrast;
  copy: DesignCopy;
  screens: readonly ShellNavEntry[];
  card: { customerName: string; village: string; ownerName: string };
}) {
  const t = await getTranslations('design');
  const colors = colorsFor(contrast);
  const surface = colors.surface[theme];
  const resolved = resolve(theme, contrast);
  return (
    <ThemeFrame theme={theme} contrast={contrast}>
      <Section title={t('colours')}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(colors).map(([name, value]) => (
            <li
              key={name}
              className="bg-surface border-border flex items-center gap-3 rounded-md border p-2"
            >
              <span
                aria-hidden
                className="border-border size-8 shrink-0 rounded-sm border"
                style={{ background: `var(--${name})` }}
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-body font-medium">{name}</span>
                <span className="text-text-muted text-caption tabular-nums">
                  {t('ratio', {
                    hex: value[theme],
                    ratio: contrastRatio(value[theme], surface).toFixed(2),
                  })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('aliases')}>
        <AliasList title={t('aliasGroup.stage')}>
          {STAGES.map((stage) => (
            <AliasItem
              key={stage}
              name={stage}
              label={t(`stage.${stage}`)}
              value={t('aliasValue', { name: stage, hex: resolved[stage] })}
            />
          ))}
        </AliasList>
        {ALIAS_GROUPS.map(({ group, names }) => (
          <AliasList key={group} title={t(`aliasGroup.${group}`)}>
            {names.map((name) => (
              <AliasItem
                key={name}
                name={name}
                label={t(`alias.${name}`)}
                value={t('aliasValue', { name, hex: resolved[name] })}
              />
            ))}
          </AliasList>
        ))}
        <AliasList title={t('aliasGroup.entity')}>
          {ENTITY_DOTS.map((name) => (
            <AliasItem
              key={name}
              name={name}
              value={t('aliasValue', { name, hex: resolved[name] })}
            />
          ))}
        </AliasList>
      </Section>

      <Section title={t('charts')}>
        <div className="flex h-24 items-end gap-2">
          {chartColors.map((chart, i) => (
            <span
              key={chart}
              aria-hidden
              className="flex-1 rounded-t-sm"
              style={{ background: `var(--${chart})`, height: `${String(40 + i * 10)}%` }}
            />
          ))}
        </div>
      </Section>

      <Section title={t('type')}>
        <ul className="flex flex-col gap-3">
          {TYPE_ROLES.map((role) => {
            const font = scale.font[role];
            return (
              <li key={role} className="flex flex-col">
                <span className="text-text-subtle text-caption">
                  {t('typeRole', { role, size: font.size, line: font.line, weight: font.weight })}
                </span>
                <span
                  style={{
                    fontSize: `var(--font-${role}-size)`,
                    lineHeight: `var(--font-${role}-line)`,
                    fontWeight: font.weight,
                  }}
                  className={
                    role === 'numeric' || role === 'figure'
                      ? 'break-words tabular-nums'
                      : 'break-words'
                  }
                >
                  {role === 'numeric' || role === 'figure' ? t('numericSample') : t('typeSample')}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={t('measures')}>
        <h4 className="text-text-subtle text-caption font-medium">{t('spacing')}</h4>
        <ul className="flex flex-col gap-1.5">
          {SPACES.map(([step, px]) => (
            <li key={step} className="flex items-center gap-3">
              <span
                aria-hidden
                className="bg-accent h-3 shrink-0 rounded-sm"
                style={{ width: `var(--space-${step})` }}
              />
              <span className="text-text-muted text-caption tabular-nums">
                {t('pxValue', { name: `space-${step}`, px })}
              </span>
            </li>
          ))}
        </ul>

        <h4 className="text-text-subtle text-caption font-medium">{t('radius')}</h4>
        <ul className="flex flex-wrap gap-4">
          {RADII.map(([name, px]) => (
            <li key={name} className="flex flex-col items-center gap-1.5">
              <span
                aria-hidden
                className="bg-surface-2 border-border-strong size-12 border"
                style={{ borderRadius: `var(--radius-${name})` }}
              />
              <span className="text-text-muted text-caption tabular-nums">
                {t('pxValue', { name: `radius-${name}`, px })}
              </span>
            </li>
          ))}
        </ul>

        <h4 className="text-text-subtle text-caption font-medium">{t('shadows')}</h4>
        <ul className="flex flex-wrap gap-4">
          {Object.keys(shadows).map((name) => (
            <li
              key={name}
              className="bg-surface border-border flex h-16 w-32 items-center justify-center rounded-lg border text-caption"
              style={{ boxShadow: `var(--${name})` }}
            >
              {name}
            </li>
          ))}
        </ul>

        <h4 className="text-text-subtle text-caption font-medium">{t('motion')}</h4>
        <p className="text-text-muted text-caption">{t('motionHint')}</p>
        <ul className="flex flex-wrap gap-4">
          {MOTIONS.map(([name, ms]) => (
            <li key={name} className="flex flex-col items-start gap-1.5">
              <span
                aria-hidden
                className="bg-surface-2 border-border hover:bg-accent-soft size-12 rounded-md border transition-[translate,background-color] ease-out hover:translate-x-4"
                style={{ transitionDuration: `var(--motion-${name})` }}
              />
              <span className="text-text-muted text-caption tabular-nums">
                {t('msValue', { name: `motion-${name}`, ms })}
              </span>
            </li>
          ))}
        </ul>

        <h4 className="text-text-subtle text-caption font-medium">{t('focus')}</h4>
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className="bg-surface border-border-strong outline-focus h-9 w-32 rounded-md border outline-2 outline-offset-2"
          />
          <span className="text-text-muted text-caption">
            {t('focusValue', { width: scale.focusRing.width, offset: scale.focusRing.offset })}
          </span>
        </div>
      </Section>

      <ComponentGallery
        theme={theme}
        contrast={contrast}
        copy={copy}
        screens={screens}
        iconSprite={menuIconsHref()}
        rows={contrastRows(theme, contrast)}
      />

      <BoardPreview copy={copy} card={card} />
    </ThemeFrame>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-text-muted text-body font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function AliasList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-text-subtle text-caption font-medium">{title}</h4>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">{children}</ul>
    </div>
  );
}

function AliasItem({ name, label, value }: { name: string; label?: string; value: string }) {
  return (
    <li className="text-body inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <span
        aria-hidden
        className="size-2.5 rounded-full"
        style={{ background: `var(--${name})` }}
      />
      {label === undefined ? null : <span>{label}</span>}
      <span className="text-text-subtle text-caption tabular-nums">{value}</span>
    </li>
  );
}

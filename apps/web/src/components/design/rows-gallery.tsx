import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ActionLook } from './action-look';
import { ChoicePreview } from './asking-preview';
import { Shelf } from './shelf';
import { headingOf, PANELS, panelOf, ThemeFrame } from './theme-frame';

const ROWS = ['a', 'b', 'c'] as const;
type Id = (typeof ROWS)[number];

const TONES = { a: 'danger', b: 'warning', c: 'info' } as const;
const WHY = { a: 'glass', b: 'bent', c: 'size' } as const;
const DO = { a: 'decide', b: 'takeIn', c: 'send' } as const;

/** A list in the room a phone gives it, whatever screen the preview is read on. */
function Phone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-full max-w-sm min-w-0 flex-col gap-2">
      <h4 className="text-text-muted text-body-dense">{title}</h4>
      {children}
    </div>
  );
}

async function PhoneRows({ here }: { here: string }) {
  const t = await getTranslations('design.rows');
  const name = {
    id: 'village',
    header: t('col.village'),
    cell: (id: Id) => <a href={here}>{t(`${id}.village`)}</a>,
  };
  return (
    <Shelf title={t('phone')}>
      <Phone title={t('chosen')}>
        <PlainTable
          caption={t('orders')}
          rows={ROWS}
          rowKey={(id) => id}
          columns={[
            name,
            {
              id: 'number',
              header: t('col.number'),
              cell: (id) => t(`${id}.number`),
              phoneLabel: null,
            },
            {
              id: 'waits',
              header: t('col.waits'),
              cell: (id) => <StatusBadge tone={TONES[id]}>{t(`${id}.waits`)}</StatusBadge>,
              phoneLabel: null,
              phonePlace: 'own',
            },
            {
              id: 'since',
              header: t('col.since'),
              cell: (id) => t(`${id}.since`),
              phoneLabel: t('col.sinceShort'),
            },
            {
              id: 'total',
              header: t('col.total'),
              cell: (id) => t(`${id}.total`),
              align: 'end',
              numeric: true,
              phoneLabel: null,
            },
          ]}
        />
      </Phone>
      <Phone title={t('returns')}>
        <PlainTable
          caption={t('returns')}
          rows={ROWS}
          rowKey={(id) => id}
          columns={[
            name,
            { id: 'why', header: t('col.why'), cell: (id) => t(WHY[id]), phoneLabel: null },
            {
              id: 'number',
              header: t('col.number'),
              cell: (id) => t(`${id}.number`),
              hideOnPhone: true,
            },
          ]}
          actions={{
            label: t('col.open'),
            cell: (id) => (
              <ActionLook href={here} quiet>
                {t(DO[id])}
              </ActionLook>
            ),
          }}
        />
      </Phone>
      <Phone title={t('all')}>
        <PlainTable
          caption={t('dealers')}
          rows={ROWS}
          rowKey={(id) => id}
          columns={[
            name,
            { id: 'kind', header: t('col.kind'), cell: () => t('dealer') },
            { id: 'number', header: t('col.number'), cell: (id) => t(`${id}.number`) },
            { id: 'orders', header: t('col.orders'), cell: () => 12, numeric: true },
            {
              id: 'visits',
              header: t('col.visits'),
              cell: () => 3,
              numeric: true,
              phoneLabel: t('col.visitsShort'),
            },
            {
              id: 'last',
              header: t('col.last'),
              cell: (id) => t(`${id}.since`),
            },
            {
              id: 'state',
              header: t('col.state'),
              cell: (id) => (
                <StatusBadge tone={id === 'b' ? 'success' : 'danger'}>
                  {t(id === 'b' ? 'onTime' : 'late')}
                </StatusBadge>
              ),
            },
            {
              id: 'due',
              header: t('col.due'),
              cell: (id) => t(`${id}.total`),
              align: 'end',
              numeric: true,
            },
          ]}
          actions={{
            label: t('call'),
            cell: () => (
              <ActionLook href={here} quiet>
                {t('call')}
              </ActionLook>
            ),
          }}
        />
      </Phone>
    </Shelf>
  );
}

/**
 * The rows of a list on a phone, a box with its unit and the two bigger looks of a choice
 * (docs/08-design-system.md §6), in every state and in the four themes.
 */
export async function RowsView() {
  const design = await getTranslations('design');
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {PANELS.map(({ theme, contrast }) => {
        const panel = panelOf(theme, contrast);
        return (
          <ThemeFrame key={panel} theme={theme} contrast={contrast}>
            <PhoneRows here={`#design-${panel}`} />
            <ChoicePreview panel={panel} theme={design(headingOf(theme, contrast))} />
          </ThemeFrame>
        );
      })}
    </div>
  );
}

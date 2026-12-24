'use client';

import type { AttendanceSiteDto, AttendanceSiteListDto } from '@shakti/contracts';
import { Button, toast, useFocusTargets } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { listAttendanceSites, setAttendanceSite } from '../../actions/attendance';
import { officesHref } from '../../screens/attendance';
import { placeOnMap } from '../../screens/office-place';
import type { SettingCompany } from '../../screens/setting-company';
import { FailureMessage } from '../screens/failure';
import { Page } from '../shell/page';
import { useBackToPlace, useFormAddress, useSettingRows } from './setting-lists';
import {
  CompanyTabs,
  FormComing,
  MapLink,
  NotFresh,
  NotInUseFilter,
  RowActions,
  SettingName,
  useFetchedForm,
} from './setting-parts';
import { useChangeOfUse } from './setting-use';

const idOf = (site: AttendanceSiteDto) => site.id;

/** The companies whose offices there are to see, which stay in reach when a read fails. */
export function OfficeTabs({
  companies,
  current,
}: {
  companies: readonly SettingCompany[];
  current: number;
}) {
  return <CompanyTabs companies={companies} current={current} hrefOf={officesHref} />;
}

/**
 * HR › Offices (HR2, docs/03-roadmap-appendix/phase5.md §7.4): one company's offices and hubs, where
 * an office check-in is measured from (`hr.attendance.site.set`). While none is in use, every
 * office check-in waits for review, and the page says so first.
 */
export function OfficesScreen({
  company,
  companies,
  sites,
  defaultRadius,
}: {
  company: SettingCompany;
  companies: readonly SettingCompany[];
  /** Every office of the company, those not in use too. */
  sites: readonly AttendanceSiteDto[];
  defaultRadius: number;
}) {
  const t = useTranslations('hr.attendance.offices');
  const setting = useTranslations('hr.settings');
  const common = useTranslations('common');
  const list = useSettingRows(
    sites,
    () => listAttendanceSites({ entityId: company.id }),
    (answer: AttendanceSiteListDto) => answer.sites,
    idOf,
  );
  const href = officesHref(company.id);
  const address = useFormAddress(href);
  const changed = list.rows.find((site) => site.id === address.changing);
  const formOpen = address.adding || changed !== undefined;
  const form = useFetchedForm(() => import('./office-form').then((m) => m.OfficeForm), formOpen);
  const [onlyNotInUse, setOnlyNotInUse] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  const places = useFocusTargets<string>();
  const backTo = useBackToPlace(!formOpen, places, main);
  const use = useChangeOfUse({
    action: setAttendanceSite,
    idOf,
    inUse: (site: AttendanceSiteDto) => site.archivedAt === null,
    whole: ({ id, entityId, name, kind, lat, lng, radiusM }, archived) => ({
      id,
      entityId,
      name,
      kind,
      lat,
      lng,
      radiusM,
      archived,
    }),
    onSaved: (saved) => {
      list.keep(saved);
      list.reload();
    },
    onAsk: list.reload,
    places,
    main,
    backTo,
  });

  const back = { href, label: t('title') };
  if (formOpen) {
    if (form.Form === undefined) {
      return (
        <FormComing
          title={
            changed === undefined
              ? t('form.addTitle')
              : t('form.changeTitle', { name: changed.name })
          }
          back={back}
          failed={form.failed}
          onRetry={form.retry}
        />
      );
    }
    return (
      <form.Form
        key={changed?.id ?? 'add'}
        site={changed}
        company={company}
        defaultRadius={defaultRadius}
        back={back}
        onClose={() => {
          if (changed === undefined) backTo();
          else backTo(changed.id);
          address.close();
        }}
        onSaved={(saved) => {
          list.keep(saved);
          backTo(saved.id);
          address.close();
          toast.success(t('form.saved'));
          list.reload();
        }}
      />
    );
  }

  const inUse = list.rows.filter((site) => site.archivedAt === null);
  const notInUse = list.rows.filter((site) => site.archivedAt !== null);
  const showing = onlyNotInUse && notInUse.length > 0;
  const rows = showing ? notInUse : inUse;
  const words = notInUse.length === 0 ? 'noneInUse' : 'allOut';
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={
        <Button ref={main} onClick={address.add}>
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      }
      tabs={<OfficeTabs companies={companies} current={company.id} />}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <NotFresh failure={list.failure} pending={list.reading} onRetry={list.reload} />
        <FailureMessage failure={use.failure} />
        {inUse.length > 0 ? null : (
          <NoticeBand
            tone="plain"
            title={t(words)}
            detail={t(`${words}Detail`, { company: company.name })}
            action={
              <Button variant="secondary" onClick={address.add}>
                {t('add')}
              </Button>
            }
          />
        )}
        <NotInUseFilter count={notInUse.length} on={showing} onChange={setOnlyNotInUse} />
        {rows.length === 0 ? null : (
          <PlainTable
            caption={t(showing ? 'captionNotInUse' : 'caption', { company: company.name })}
            rows={rows}
            rowKey={idOf}
            columns={[
              {
                id: 'name',
                header: t('columns.name'),
                primary: true,
                cell: (site) => (
                  <SettingName
                    name={site.name}
                    detail={t(`kinds.${site.kind}`)}
                    notInUse={site.archivedAt !== null}
                  />
                ),
              },
              {
                id: 'within',
                header: t('columns.within'),
                numeric: true,
                cell: (site) => t('within', { count: site.radiusM }),
              },
            ]}
            actions={{
              label: common('rowActions', { name: t('title') }),
              cell: (site) => (
                <RowActions
                  name={site.name}
                  label={setting('change')}
                  spoken={setting('changeLabel', { name: site.name })}
                  place={site.id}
                  places={places}
                  linkAs={MapLink}
                  onPress={() => {
                    address.change(site.id);
                  }}
                  items={[
                    { id: 'map', label: t('seeOnMap'), href: placeOnMap(site) },
                    use.item(site, rows),
                  ]}
                />
              ),
            }}
          />
        )}
      </div>
      {use.question(
        list.rows,
        rows,
        (site) =>
          `${t('takeOut.intro', { name: site.name, company: company.name })} ${t('takeOut.effect')}`,
      )}
    </Page>
  );
}

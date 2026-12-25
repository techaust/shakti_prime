import { describe, expect, it } from 'vitest';
import { movedReportAddress } from './report-addresses';
import { REPORT_SLUGS } from './inventory-reports';
import { PERIOD_REPORTS } from './reports';

// Where each report's old address leads now that there is one library
// (docs/runs/phase7/vs-insight.md point 1), with the choices of the link kept.

const SLUGS = Object.values(REPORT_SLUGS);

describe('movedReportAddress', () => {
  it('sends the second library to the one library', () => {
    expect(movedReportAddress('/inventory/reports')).toBe('/reports');
    expect(movedReportAddress('/inventory/reports', { entity: '2' })).toBe('/reports?entity=2');
  });

  it('sends each of the five stock reports to its own page, its choices kept', () => {
    expect(SLUGS).toHaveLength(5);
    for (const slug of SLUGS) {
      expect(movedReportAddress(`/inventory/reports/${slug}`)).toBe(`/reports/${slug}`);
    }
    expect(
      movedReportAddress('/inventory/reports/movements', {
        entity: '1',
        from: '2026-12-01',
        to: '2026-12-20',
      }),
    ).toBe('/reports/movements?entity=1&from=2026-12-01&to=2026-12-20');
  });

  it('sends ad ROI to leads and orders by campaign, its dates kept', () => {
    expect(movedReportAddress('/reports/ad_roi')).toBe('/reports/funnel?group=campaign');
    expect(movedReportAddress('/reports/ad_roi', { from: '2026-11-01', to: '2026-11-30' })).toBe(
      '/reports/funnel?from=2026-11-01&to=2026-11-30&group=campaign',
    );
    // Ad ROI took no grouping, so one typed beside it does not win.
    expect(movedReportAddress('/reports/ad_roi', { group: 'source' })).toBe(
      '/reports/funnel?group=campaign',
    );
  });

  it('keeps a choice given twice and writes it safely', () => {
    expect(
      movedReportAddress('/inventory/reports/stock-on-hand', {
        q: 'a&b=c d',
        hub: ['x', 'y'],
        empty: undefined,
      }),
    ).toBe('/reports/stock-on-hand?q=a%26b%3Dc+d&hub=x&hub=y');
  });

  it('moves nothing else', () => {
    for (const address of [
      '/reports',
      '/reports/funnel',
      '/inventory/reports/other',
      '/inventory/reports/stock-on-hand/more',
      '/inventory/valuation',
      '//elsewhere.example/reports/ad_roi',
    ]) {
      expect(movedReportAddress(address), address).toBeUndefined();
    }
  });

  it('gives the stock reports addresses no other report has', () => {
    const taken: readonly string[] = [...PERIOD_REPORTS, 'job-cost-variance'];
    expect(SLUGS.filter((slug) => taken.includes(slug))).toEqual([]);
  });
});

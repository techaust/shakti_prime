import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const bos = join(import.meta.dirname, '..', '..', 'app', '(bos)');
const components = join(import.meta.dirname, '..');

/**
 * The pages that still hand `Page` their buttons as one lump (`actions`). Each area moves its own
 * into the header's places (`primary`, `secondary`, `more`, `tabs`) and takes its line off; a new
 * page never joins, and the property goes with the last line.
 */
const STILL_IN_ONE_LUMP = [
  'admin/agents/concierge/page.tsx',
  'admin/agents/copilot/page.tsx',
  'admin/agents/page.tsx',
  'admin/agents/runs/[id]/page.tsx',
  'admin/agents/runs/page.tsx',
  'admin/agents/shadow/page.tsx',
  'admin/roles/[roleKey]/page.tsx',
  'calling/page.tsx',
  'converting/page.tsx',
  'finance/job-costs/[orderId]/page.tsx',
  'hr/incentives/page.tsx',
  'imports/[entityId]/[jobId]/page.tsx',
  'imports/page.tsx',
  'inventory/dispatch/[id]/page.tsx',
  'inventory/reports/[report]/page.tsx',
  'inventory/returns/[id]/page.tsx',
  'inventory/stock/[entityId]/[itemId]/page.tsx',
  'inventory/surplus/page.tsx',
  'inventory/valuation/page.tsx',
  'knowledge/files/[knowledgeFileId]/page.tsx',
  'leads/board/page.tsx',
  'leads/page.tsx',
  'orders/[entityId]/[orderId]/page.tsx',
  'orders/new/page.tsx',
  'procurement/orders/[id]/page.tsx',
  'projects/[entityId]/[projectId]/page.tsx',
  'quotes/[entityId]/[quoteId]/page.tsx',
  'quotes/new/page.tsx',
  'reports/[report]/page.tsx',
  'reports/job-cost-variance/page.tsx',
  'targets/page.tsx',
];

const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name.endsWith('.tsx') && !name.includes('.test.') ? [path] : [];
  });

/** And the screens that draw their own `Page` from `components/`. */
const SCREENS_IN_ONE_LUMP = [
  'agents/agent-shadow-report-page.tsx',
  'agents/shadow-review-page.tsx',
  'customers/account-screen.tsx',
  'finance/expense-claim-screen.tsx',
  'inventory/serial-screen.tsx',
  'inventory/warranty-claim-screen.tsx',
  'orders/order-screen.tsx',
  'orders/order-without-prices-screen.tsx',
  'privacy/privacy-case-screen.tsx',
  'privacy/privacy-incidents-screen.tsx',
  'quotes/quote-screen.tsx',
];

/** The files under a folder that hand `Page` its buttons as one lump. */
const inOneLump = (dir: string) =>
  pages(dir)
    .filter((path) => {
      const text = readFileSync(path, 'utf8');
      return text.includes("/shell/page'") && /\bactions(?:=|:)/.test(text);
    })
    .map((path) => relative(dir, path).replaceAll('\\', '/'))
    .sort();

describe("the buttons of a page's header", () => {
  it('stand in their places, but for the pages an area has still to move', () => {
    expect(inOneLump(bos)).toEqual([...STILL_IN_ONE_LUMP].sort());
    expect(inOneLump(components)).toEqual([...SCREENS_IN_ONE_LUMP].sort());
  });
});

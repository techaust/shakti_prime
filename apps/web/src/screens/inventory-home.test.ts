import { describe, expect, it } from 'vitest';
import { CLAIM_FIGURE_STATES, COUNT_FIGURE_STATES } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import {
  CLAIM_STATE,
  COUNT_STATE,
  FIGURE_GROUPS,
  figureHref,
  hasInventoryHome,
  homeCompanies,
  homeView,
  visibleFigures,
} from './inventory-home';
import en from '../../messages/en.json';
import { INVENTORY_HOME_FIGURES } from './contract-values';

describe('the Inventory home (H4)', () => {
  it('groups every figure once, in the contract’s order', () => {
    expect(FIGURE_GROUPS.flatMap((g) => g.figures)).toEqual([...INVENTORY_HOME_FIGURES]);
  });

  it('names what is marked ready by its state, since some of it cannot leave yet', () => {
    // The figure and the filter it opens say the same, and not what a row says that may go.
    expect(en.inventoryHome.figures.ready).toBe('Marked ready');
    expect(en.dispatch.filters.ready).toBe(en.inventoryHome.figures.ready);
    expect(en.dispatch.work.ready).toBe('Ready to leave');
  });

  it('shows each figure whose list opens for the role, and the home only to stock readers', () => {
    for (const role of [
      'inventory_manager',
      'general_manager',
      'executive',
      'store_manager',
      'project_manager',
      'accounts',
    ] as const) {
      const grants = grantsForRole(role);
      expect(hasInventoryHome(grants), role).toBe(true);
      expect(visibleFigures(grants), role).toEqual([...INVENTORY_HOME_FIGURES]);
    }
    for (const role of [
      'field_engineer',
      'tele_caller_cc',
      'sales_team_lead',
      'hr_admin',
    ] as const) {
      expect(hasInventoryHome(grantsForRole(role)), role).toBe(false);
    }
    // A counter who reads no stock opens the counts alone.
    expect(visibleFigures([{ key: 'inventory.count.record', scope: 'entity' }])).toEqual([
      'countsOpen',
      'countsCounting',
      'countsInReview',
    ]);
  });

  it('opens each figure’s list in its company, filtered to exactly what it counts', () => {
    expect(figureHref('toPick', 2)).toBe('/inventory/dispatch?company=2&view=to_do&kind=to_pick');
    expect(figureHref('ready', 2)).toBe('/inventory/dispatch?company=2&view=to_do&kind=ready');
    expect(figureHref('ewayLapsing', 2)).toBe(
      '/inventory/dispatch?company=2&view=on_the_road&kind=bill_ends',
    );
    expect(figureHref('reorderAlerts', 1)).toBe(
      '/inventory/reports/purchase-orders?company=1&view=reorder_alerts',
    );
    expect(figureHref('awaitingApproval', 1)).toBe(
      '/inventory/reports/purchase-orders?company=1&view=awaiting_approval',
    );
    expect(figureHref('overdueOrders', 1)).toBe(
      '/inventory/reports/purchase-orders?company=1&view=overdue',
    );
    expect(figureHref('receiptsToday', 1)).toBe(
      '/inventory/reports/purchase-orders?company=1&view=received_today',
    );
    expect(figureHref('countsOpen', 1)).toBe('/inventory/counts?company=1&state=open');
    expect(figureHref('countsCounting', 1)).toBe('/inventory/counts?company=1&state=counting');
    expect(figureHref('countsInReview', 1)).toBe('/inventory/counts?company=1&state=review');
    expect(figureHref('claimsRaised', 3)).toBe('/inventory/warranty?company=3&state=raised');
    expect(figureHref('claimsSerialIdentified', 3)).toBe(
      '/inventory/warranty?company=3&state=serial_identified',
    );
    expect(figureHref('claimsReplacementIssued', 3)).toBe(
      '/inventory/warranty?company=3&state=replacement_issued',
    );
    expect(figureHref('supplierClaims', 3)).toBe('/inventory/warranty?company=3&state=rma_raised');
    expect(figureHref('belowReorder', 1)).toBe('/inventory/stock?company=1&view=low');
    expect(figureHref('noMovement', 1)).toBe(
      '/inventory/stock?company=1&view=items&only=no_movement',
    );
    expect(figureHref('toPutAway', 1)).toBe(
      '/inventory/stock?company=1&view=items&only=to_put_away',
    );
    expect(figureHref('inQuarantine', 4)).toBe(
      '/inventory/stock?company=4&view=items&only=in_quarantine',
    );
  });

  it('opens the count and claim states the home counts them by', () => {
    expect(COUNT_STATE).toEqual(COUNT_FIGURE_STATES);
    expect(CLAIM_STATE).toEqual(CLAIM_FIGURE_STATES);
  });

  it('lists the companies of the request where the person reads stock', () => {
    const entities = [
      { entityId: 1, entityName: 'Shakti Supreme', grants: grantsForRole('inventory_manager') },
      { entityId: 2, entityName: 'Agro Solar Hub', grants: grantsForRole('tele_caller_cc') },
      { entityId: 3, entityName: 'RCREF', grants: grantsForRole('store_manager') },
    ];
    expect(homeCompanies([1, 2], entities).map((c) => c.entityId)).toEqual([1]);
    expect(homeCompanies([1, 2, 3], entities).map((c) => c.name)).toEqual([
      'Shakti Supreme',
      'RCREF',
    ]);
  });

  it('reads the home view from the address', () => {
    expect(homeView('inventory')).toBe('inventory');
    expect(homeView(['inventory'])).toBe('inventory');
    expect(homeView('sales')).toBe('own');
    expect(homeView(undefined)).toBe('own');
  });
});

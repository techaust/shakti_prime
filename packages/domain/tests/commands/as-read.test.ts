// What a person read is what happens (`assertAsRead()`), whole on real Postgres: a page read on one
// connection, another person's change committed on a second, then the press. The command is this
// file's own: a note on a draft purchase order, whose lines carry a rate that not everyone may
// read. The change is the real `procurement.po.update`. Values are test data.
import {
  AGENT_PRINCIPAL_IDS,
  AsReadChange,
  DomainError,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assertAsRead } from '../../src/command/as-read';
import type { CommandContext } from '../../src/command/context';
import { defineCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { createPurchaseOrder, updatePurchaseOrder } from '../../src/commands/procurement/orders';
import { allowTestCommand } from '../../src/testing';
import { heldCommand, meets } from '../held-command';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

'use server';

// Settings › Tax calls these. The rates themselves are client data (workshop inputs PRICE-4 and
// PRICE-6, the CA's golden set, ADR 0007): nothing is seeded, Accounts enters them here.

import {
  SetCompositeRuleInput,
  SetTaxRateInput,
  TakeBackCompositeRuleInput,
  TakeBackTaxRateInput,
  type CompositeRuleDto,
  type TakenBackDto,
  type TaxRateDto,
  type TaxSettingsDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  readTaxSettings as readTaxSettingsQuery,
  setCompositeRule as setCompositeRuleCommand,
  setTaxRate as setTaxRateCommand,
  takeBackCompositeRule as takeBackCompositeRuleCommand,
  takeBackTaxRate as takeBackTaxRateCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** Thin wrapper (docs/06-api.md §4): parse → request context → command → DTO. */
export async function setTaxRate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TaxRateDto>> {
  return toResult('setTaxRate', async () => {
    const principal = await signedIn();
    const input = parseInput(SetTaxRateInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      setTaxRateCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The goods and services split of a composite supply for a segment, from a date. */
export async function setCompositeRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<CompositeRuleDto>> {
  return toResult('setCompositeRule', async () => {
    const principal = await signedIn();
    const input = parseInput(SetCompositeRuleInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      setCompositeRuleCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** A GST rate entered by mistake is taken away, while no paper carries it. */
export async function takeBackTaxRate(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TakenBackDto>> {
  return toResult('takeBackTaxRate', async () => {
    const principal = await signedIn();
    const input = parseInput(TakeBackTaxRateInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      takeBackTaxRateCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The same for a split of goods and services. */
export async function takeBackCompositeRule(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<TakenBackDto>> {
  return toResult('takeBackCompositeRule', async () => {
    const principal = await signedIn();
    const input = parseInput(TakeBackCompositeRuleInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      takeBackCompositeRuleCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Settings › Tax: every GST rate and composite-supply rule with its period. */
export async function readTaxSettings(): Promise<ActionResult<TaxSettingsDto>> {
  return toResult('readTaxSettings', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (context) => readTaxSettingsQuery(context), {
      name: 'readTaxSettings',
    });
  });
}

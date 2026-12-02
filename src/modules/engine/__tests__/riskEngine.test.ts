import { describe, expect, it } from 'vitest';
import type { Batch } from '../../../shared/types/types';
import { addDays } from '../../data/utils/dates';
import { resolveEngineConfig, runRiskEngine } from '../index';

const TODAY = '2026-12-02';

function makeBatch(overrides: Partial<Batch> & { daysUntilExpiry?: number } = {}): Batch {
  const { daysUntilExpiry = 120, ...rest } = overrides;
  return {
    productId: 'P1',
    productName: 'Napa 500mg',
    strength: '500mg',
    unit: 'strips',
    batchId: 'B1',
    quantity: 100,
    expiryDate: addDays(TODAY, daysUntilExpiry),
    supplierId: 'ACI',
    supplier: 'ACI Limited',
    returnAccepted: true,
    returnCutoffDays: 90,
    discountAllowed: true,
    maxDiscountPercent: 20,
    costPrice: 10,
    salesSpeed: 0.2,
    ...rest,
  };
}

describe('Module B: Risk Engine (TypeScript)', () => {
  it('computes dinBaki and respects Member 1 expiryDate === today is NOT expired', () => {
    const result = runRiskEngine(
      [
        makeBatch({ batchId: 'B_EXPIRED', daysUntilExpiry: -3 }),
        makeBatch({
          batchId: 'B_TODAY',
          daysUntilExpiry: 0,
          returnAccepted: false,
          returnCutoffDays: null,
          discountAllowed: false,
        }),
      ],
      TODAY,
    );
    expect(result.decisions).toHaveLength(0);
    expect(result.lost).toHaveLength(2);
    const byId = Object.fromEntries(result.lost.map((b) => [b.batchId, b]));
    expect(byId.B_EXPIRED.dinBaki).toBe(-3);
    expect(byId.B_EXPIRED.reasonCode).toBe('EXPIRED');
    // expiryDate === today -> dinBaki === 0 -> not EXPIRED, falls through to NO_ACTION_POSSIBLE
    expect(byId.B_TODAY.dinBaki).toBe(0);
    expect(byId.B_TODAY.reasonCode).toBe('NO_ACTION_POSSIBLE');
  });

  it('handles ACI (90) vs Square (60) return deadlines', () => {
    const result = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_ACI',
          supplierId: 'ACI',
          returnCutoffDays: 90,
          daysUntilExpiry: 100,
          salesSpeed: 0.1,
        }),
        makeBatch({
          batchId: 'B_SQ',
          supplierId: 'SQUARE',
          returnCutoffDays: 60,
          daysUntilExpiry: 100,
          salesSpeed: 0.1,
        }),
      ],
      TODAY,
    );
    const byId = Object.fromEntries(result.decisions.map((d) => [d.batchId, d]));
    expect(byId.B_ACI.returnDinBaki).toBe(10);
    expect(byId.B_ACI.state).toBe('ActToday');
    expect(byId.B_SQ.returnDinBaki).toBe(40);
    expect(byId.B_SQ.state).toBe('Watch');
  });

  it('handles no return rule (returnAccepted=false)', () => {
    const result = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_NR',
          returnAccepted: false,
          returnCutoffDays: null,
          daysUntilExpiry: 45,
          discountAllowed: true,
        }),
      ],
      TODAY,
    );
    expect(result.decisions).toHaveLength(1);
    expect(result.decisions[0].returnDeadline).toBeNull();
    expect(result.decisions[0].state).toBe('DiscountOnly');
    expect(result.decisions[0].options.map((o) => o.type)).toEqual(['Discount']);
  });

  it('suppresses fast movers even near expiry', () => {
    const result = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_FAST',
          daysUntilExpiry: 20,
          quantity: 40,
          salesSpeed: 2.5,
        }),
      ],
      TODAY,
    );
    expect(result.decisions).toHaveLength(0);
    expect(result.lost).toHaveLength(0);
    expect(result.safeCount).toBe(1);
  });

  it('catches slow movers at 180 days as Watch and treats 181 days as Safe', () => {
    const watchRes = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_180',
          daysUntilExpiry: 180,
          returnCutoffDays: 90,
          salesSpeed: 0.1,
        }),
      ],
      TODAY,
    );
    expect(watchRes.decisions[0].state).toBe('Watch');
    expect(watchRes.decisions[0].flagged).toBe(true);

    const safeRes = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_181',
          daysUntilExpiry: 181,
          returnCutoffDays: 90,
          salesSpeed: 0.1,
        }),
      ],
      TODAY,
    );
    expect(safeRes.decisions).toHaveLength(0);
    expect(safeRes.safeCount).toBe(1);
  });

  it('applies ActToday boundary at exactly 14 days', () => {
    const result = runRiskEngine(
      [
        makeBatch({ batchId: 'B_14', daysUntilExpiry: 104, returnCutoffDays: 90, salesSpeed: 0.1 }),
        makeBatch({ batchId: 'B_15', daysUntilExpiry: 105, returnCutoffDays: 90, salesSpeed: 0.1 }),
      ],
      TODAY,
    );
    const byId = Object.fromEntries(result.decisions.map((d) => [d.batchId, d]));
    expect(byId.B_14.state).toBe('ActToday');
    expect(byId.B_14.needsDecisionToday).toBe(true);
    expect(byId.B_15.state).toBe('Watch');
    expect(byId.B_15.needsDecisionToday).toBe(false);
  });

  it('classifies return passed + discount allowed as DiscountOnly, and no discount as Lost', () => {
    const result = runRiskEngine(
      [
        makeBatch({ batchId: 'B_DISC', daysUntilExpiry: 30, discountAllowed: true }),
        makeBatch({ batchId: 'B_DISC_URG', daysUntilExpiry: 7, discountAllowed: true }),
        makeBatch({ batchId: 'B_LOST', daysUntilExpiry: 30, discountAllowed: false }),
      ],
      TODAY,
    );
    const byId = Object.fromEntries(result.decisions.map((d) => [d.batchId, d]));
    expect(byId.B_DISC.state).toBe('DiscountOnly');
    expect(byId.B_DISC.needsDecisionToday).toBe(false);
    expect(byId.B_DISC_URG.state).toBe('DiscountOnly');
    expect(byId.B_DISC_URG.needsDecisionToday).toBe(true);

    expect(result.lost).toHaveLength(1);
    expect(result.lost[0].batchId).toBe('B_LOST');
    expect(result.lost[0].options.map((o) => o.type)).toEqual(['Nothing']);
  });

  it('treats salesSpeed === null as NO_HISTORY (low confidence, never suppressed)', () => {
    const result = runRiskEngine(
      [makeBatch({ batchId: 'B_NULL_SPD', daysUntilExpiry: 100, salesSpeed: null })],
      TODAY,
    );
    expect(result.decisions).toHaveLength(1);
    expect(result.decisions[0].willSellOut).toBe(false);
    expect(result.decisions[0].confidence).toBe('low');
    expect(result.decisions[0].reasonCode).toBe('NO_HISTORY');
  });

  it('handles salesSpeed === 0 and missing costPrice gracefully', () => {
    const result = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_ZERO',
          daysUntilExpiry: 100,
          costPrice: null,
          salesSpeed: 0,
        }),
      ],
      TODAY,
    );
    expect(result.decisions).toHaveLength(1);
    expect(result.decisions[0].daysToSellOut).toBe(Infinity);
    expect(result.decisions[0].willSellOut).toBe(false);
    expect(result.decisions[0].valueAtRisk).toBeNull();
  });

  it('ranks needsDecisionToday first, then priorityScore descending', () => {
    const result = runRiskEngine(
      [
        makeBatch({
          batchId: 'B_HIGH_WATCH',
          daysUntilExpiry: 140,
          quantity: 100,
          costPrice: 100,
        }),
        makeBatch({
          batchId: 'B_LOW_WATCH',
          daysUntilExpiry: 170,
          quantity: 10,
          costPrice: 10,
          salesSpeed: 0.05,
        }),
        makeBatch({
          batchId: 'B_URGENT',
          daysUntilExpiry: 100,
          quantity: 10,
          costPrice: 10,
          salesSpeed: 0.05,
        }),
      ],
      TODAY,
    );
    expect(result.decisions.map((d) => d.batchId)).toEqual([
      'B_URGENT',
      'B_HIGH_WATCH',
      'B_LOW_WATCH',
    ]);
    expect(result.decisions.map((d) => d.rank)).toEqual([1, 2, 3]);
  });

  it('honors config overrides, fails fast on invalid config, and respects excludeBatchIds', () => {
    const batch = makeBatch({ batchId: 'B_CFG', daysUntilExpiry: 110 });
    expect(runRiskEngine([batch], TODAY).decisions[0].state).toBe('Watch');
    expect(
      runRiskEngine([batch], TODAY, { actTodayDays: 21 }).decisions[0].state,
    ).toBe('ActToday');

    expect(() => resolveEngineConfig({ wUrgency: 0.7, wValue: 0.5 })).toThrow();
    expect(() =>
      resolveEngineConfig({ earlyWatchDays: 10, actTodayDays: 14 }),
    ).toThrow();

    const excluded = runRiskEngine(
      [
        makeBatch({ batchId: 'B_EXCL', daysUntilExpiry: 100 }),
        makeBatch({ batchId: 'B_KEEP', daysUntilExpiry: 100 }),
      ],
      TODAY,
      undefined,
      new Set(['B_EXCL']),
    );
    expect(excluded.decisions.map((d) => d.batchId)).toEqual(['B_KEEP']);
  });
});

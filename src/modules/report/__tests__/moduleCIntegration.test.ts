import { beforeEach, describe, expect, it } from 'vitest';
import { getBatchRecords } from '../../data';
import {
  addBatch,
  addProduct,
  recordSale,
  returnToSupplier,
} from '../../data/services/registerService';
import { updateDiscountRule } from '../../data/services/rulesService';
import {
  MemoryStorageAdapter,
  type ServiceDeps,
} from '../../data/services/storage';
import { addSupplier } from '../../data/services/suppliersService';
import { addDays } from '../../data/utils/dates';
import { runRiskEngine } from '../../engine';
import { moduleBAdapter } from '../services/moduleBAdapter';

function createTestDeps(): Partial<ServiceDeps> {
  let seq = 1;
  return {
    storage: new MemoryStorageAdapter(),
    generateId: () => `id-${seq++}`,
  };
}

describe('Module C integration with Module A and Module B', () => {
  const today = '2026-12-26';
  let deps: Partial<ServiceDeps>;

  beforeEach(() => {
    deps = createTestDeps();
  });

  it('adapts live Module A + Module B ActToday, DiscountOnly, and Watch batches accurately', () => {
    const supAccepts = addSupplier(
      { name: 'Square', returnAccepted: true, returnCutoffDays: 30 },
      deps,
    );
    const supNoReturn = addSupplier(
      { name: 'NoReturnCo', returnAccepted: false, returnCutoffDays: null },
      deps,
    );
    expect(supAccepts.ok && supNoReturn.ok).toBe(true);
    if (!supAccepts.ok || !supNoReturn.ok) return;

    // 1. ActToday item: return deadline in 6 days, discount not allowed
    const p1 = addProduct(
      {
        name: 'Seclo',
        strength: '20mg',
        unit: 'boxes',
        supplierId: supAccepts.value.id,
        costPrice: 400,
      },
      today,
      deps,
    );
    // 2. Watch item: return deadline in 65 days (expiry 03/2027)
    const p2 = addProduct(
      {
        name: 'Comet XR',
        strength: '500mg',
        unit: 'boxes',
        supplierId: supAccepts.value.id,
        costPrice: 180,
      },
      today,
      deps,
    );
    // 3. DiscountOnly item: supplier does not accept returns, expiring in 5 days
    const p3 = addProduct(
      {
        name: 'Maxpro',
        strength: '20mg',
        unit: 'boxes',
        supplierId: supNoReturn.value.id,
        costPrice: null,
      },
      today,
      deps,
    );

    expect(p1.ok && p2.ok && p3.ok).toBe(true);
    if (!p1.ok || !p2.ok || !p3.ok) return;

    const r2 = updateDiscountRule(
      p2.value.id,
      { discountAllowed: true, maxDiscountPercent: 25 },
      deps,
    );
    const r3 = updateDiscountRule(
      p3.value.id,
      { discountAllowed: true, maxDiscountPercent: 30 },
      deps,
    );
    expect(r2.ok && r3.ok).toBe(true);

    const b1 = addBatch(
      { productId: p1.value.id, quantity: 12, expiry: '01/2027' },
      today,
      deps,
    );
    const b2 = addBatch(
      { productId: p2.value.id, quantity: 20, expiry: '03/2027' },
      today,
      deps,
    );
    const b3 = addBatch(
      { productId: p3.value.id, quantity: 8, expiry: '12/2026' },
      today,
      deps,
    );
    expect(b1.ok && b2.ok && b3.ok).toBe(true);
    if (!b1.ok || !b2.ok || !b3.ok) return;

    // Record slow sale on p1 (deducts 1 unit from b1 -> 11 remaining)
    recordSale(
      { productId: p1.value.id, quantity: 1, date: addDays(today, -10) },
      today,
      deps,
    );

    const batches = getBatchRecords(today, deps);
    const batchById = new Map(batches.map((b) => [b.batchId, b]));
    const engineOut = runRiskEngine(batches, today);

    const todayDecisions = engineOut.decisions
      .filter((d) => d.needsDecisionToday)
      .map((d) =>
        moduleBAdapter.adaptEngineDecision(
          d,
          batchById.get(d.batchId),
          `CYCLE-${today}`,
        ),
      );

    const watchItems = engineOut.decisions
      .filter((d) => !d.needsDecisionToday)
      .map((d) => moduleBAdapter.adaptEngineWatch(d));

    expect(todayDecisions.length).toBe(2);
    expect(watchItems.length).toBe(1);
    expect(watchItems[0].productName).toBe('Comet XR');

    const seclo = todayDecisions.find((d) => d.productName === 'Seclo');
    expect(seclo).toBeDefined();
    expect(seclo?.availableActions).toEqual(['RETURNED', 'DISMISS', 'SNOOZE']);
    expect(seclo?.discountAllowed).toBe(false);
    expect(seclo?.potentialValue).toBe(4400);

    const maxpro = todayDecisions.find((d) => d.productName === 'Maxpro');
    expect(maxpro).toBeDefined();
    expect(maxpro?.returnDeadlineStatus).toBe('NOT_ACCEPTED');
    expect(maxpro?.availableActions).toEqual([
      'DISCOUNTED',
      'DISMISS',
      'SNOOZE',
    ]);
    expect(maxpro?.potentialValue).toBeNull();
    expect(maxpro?.discountRecoveryRate).toBeCloseTo(0.7, 4);

    // Returning remaining Seclo boxes through Module A deducts stock cleanly
    const ret = returnToSupplier(
      {
        batchId: b1.value.id,
        quantity: 11,
        date: today,
        note: 'Returned via Module C',
      },
      today,
      deps,
    );
    expect(ret.ok).toBe(true);
    expect(
      getBatchRecords(today, deps).some((b) => b.batchId === b1.value.id),
    ).toBe(false);
  });
});

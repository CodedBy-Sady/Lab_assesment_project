import { describe, expect, it } from 'vitest';
import { getBatchRecords } from '../index';
import {
  addBatch,
  addProduct,
  editBatch,
  editProduct,
  getBatchesForProduct,
  getSales,
  getStockMovements,
  receiveStock,
  recordSale,
  returnToSupplier,
} from '../services/registerService';
import { updateDiscountRule } from '../services/rulesService';
import { getSalesSpeed, updateSettings } from '../services/salesSpeedService';
import { MemoryStorageAdapter } from '../services/storage';
import {
  addSupplier,
  deleteSupplier,
  editSupplier,
  getSuppliers,
} from '../services/suppliersService';

function makeDeps() {
  let n = 0;
  return {
    storage: new MemoryStorageAdapter(),
    generateId: () => {
      n += 1;
      return `id-${n}`;
    },
  };
}

const TODAY = '2026-12-02';

describe('suppliersService (FR5)', () => {
  it('forces null cutoff when returnAccepted is false on add and edit', () => {
    const deps = makeDeps();

    const added = addSupplier(
      { name: '  ACI   Limited ', returnAccepted: false, returnCutoffDays: 90 },
      deps,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.value.name).toBe('ACI Limited');
    expect(added.value.returnAccepted).toBe(false);
    expect(added.value.returnCutoffDays).toBeNull();

    const editedToTrue = editSupplier(
      added.value.id,
      { name: 'ACI Limited', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    expect(editedToTrue.ok).toBe(true);
    if (!editedToTrue.ok) return;
    expect(editedToTrue.value.returnCutoffDays).toBe(60);

    const switchedBackFalse = editSupplier(
      added.value.id,
      { name: 'ACI Limited', returnAccepted: false, returnCutoffDays: 60 },
      deps,
    );
    expect(switchedBackFalse.ok).toBe(true);
    if (!switchedBackFalse.ok) return;
    expect(switchedBackFalse.value.returnAccepted).toBe(false);
    expect(switchedBackFalse.value.returnCutoffDays).toBeNull();
  });

  it('rejects duplicate supplier names case-insensitively and invalid cutoffs', () => {
    const deps = makeDeps();
    addSupplier(
      { name: 'Square Pharma', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );

    const dup = addSupplier(
      { name: '  square   pharma ', returnAccepted: true, returnCutoffDays: 30 },
      deps,
    );
    expect(dup.ok).toBe(false);

    const negCutoff = addSupplier(
      { name: 'Beximco', returnAccepted: true, returnCutoffDays: -1 },
      deps,
    );
    expect(negCutoff.ok).toBe(false);

    const overCutoff = addSupplier(
      { name: 'Beximco', returnAccepted: true, returnCutoffDays: 731 },
      deps,
    );
    expect(overCutoff.ok).toBe(false);
  });

  it('allows deleting unused supplier and blocks deleting supplier in use', () => {
    const deps = makeDeps();
    const s1 = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    const s2 = addSupplier(
      { name: 'Unused Co', returnAccepted: false, returnCutoffDays: null },
      deps,
    );
    expect(s1.ok && s2.ok).toBe(true);
    if (!s1.ok || !s2.ok) return;

    addProduct(
      { name: 'Napa Extra', unit: 'strips', supplierId: s1.value.id },
      TODAY,
      deps,
    );

    const delInUse = deleteSupplier(s1.value.id, deps);
    expect(delInUse.ok).toBe(false);

    const delUnused = deleteSupplier(s2.value.id, deps);
    expect(delUnused.ok).toBe(true);
    expect(getSuppliers(deps)).toHaveLength(1);
  });
});

describe('registerService products & batches (FR1, FR2, FR9)', () => {
  it('rejects missing supplier and duplicate normalized product key', () => {
    const deps = makeDeps();
    const missing = addProduct(
      { name: 'Napa', unit: 'strips', supplierId: 'non-existent' },
      TODAY,
      deps,
    );
    expect(missing.ok).toBe(false);

    const sup = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');

    const p1 = addProduct(
      {
        name: 'Seclo',
        strength: '20mg',
        unit: 'boxes',
        supplierId: sup.value.id,
        costPrice: 45.5,
      },
      TODAY,
      deps,
    );
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.value.discountAllowed).toBe(false);
    expect(p1.value.maxDiscountPercent).toBeNull();

    // Duplicate with different spacing/casing
    const dup = addProduct(
      {
        name: '  seclo ',
        strength: ' 20MG ',
        unit: 'boxes',
        supplierId: sup.value.id,
      },
      TODAY,
      deps,
    );
    expect(dup.ok).toBe(false);

    // Same name but different strength is allowed
    const diffStrength = addProduct(
      {
        name: 'Seclo',
        strength: '40mg',
        unit: 'boxes',
        supplierId: sup.value.id,
      },
      TODAY,
      deps,
    );
    expect(diffStrength.ok).toBe(true);

    // Editing product preserves batches and validates costPrice decimals
    addBatch(
      { productId: p1.value.id, quantity: 12, expiry: '01/2027' },
      TODAY,
      deps,
    );
    const badCost = editProduct(
      p1.value.id,
      {
        name: 'Seclo',
        strength: '20mg',
        unit: 'boxes',
        supplierId: sup.value.id,
        costPrice: 12.345,
      },
      deps,
    );
    expect(badCost.ok).toBe(false);

    const edited = editProduct(
      p1.value.id,
      {
        name: 'Seclo',
        strength: '20mg',
        unit: 'packs',
        supplierId: sup.value.id,
        costPrice: 50,
      },
      deps,
    );
    expect(edited.ok).toBe(true);
    expect(getBatchesForProduct(p1.value.id, deps)).toHaveLength(1);
  });

  it('validates batch quantities, past expiry, expiry == today, and duplicate expiry', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const prod = addProduct(
      { name: 'Napa Extra', unit: 'strips', supplierId: sup.value.id },
      TODAY,
      deps,
    );
    if (!prod.ok) throw new Error('Expected product');

    // Negative, zero, decimal quantities rejected
    expect(
      addBatch(
        { productId: prod.value.id, quantity: 0, expiry: '03/2027' },
        TODAY,
        deps,
      ).ok,
    ).toBe(false);
    expect(
      addBatch(
        { productId: prod.value.id, quantity: -5, expiry: '03/2027' },
        TODAY,
        deps,
      ).ok,
    ).toBe(false);
    expect(
      addBatch(
        { productId: prod.value.id, quantity: 2.5, expiry: '03/2027' },
        TODAY,
        deps,
      ).ok,
    ).toBe(false);

    // Past expiry rejected
    const past = addBatch(
      { productId: prod.value.id, quantity: 10, expiry: '2026-12-01' },
      TODAY,
      deps,
    );
    expect(past.ok).toBe(false);

    // expiry === today is allowed
    const todayBatch = addBatch(
      { productId: prod.value.id, quantity: 5, expiry: TODAY },
      TODAY,
      deps,
    );
    expect(todayBatch.ok).toBe(true);

    // Duplicate expiry rejected with Receive stock guidance
    const dupExpiry = addBatch(
      { productId: prod.value.id, quantity: 5, expiry: TODAY },
      TODAY,
      deps,
    );
    expect(dupExpiry.ok).toBe(false);
    if (!dupExpiry.ok) {
      expect(dupExpiry.errors[0].message.toLowerCase()).toContain('receive stock');
    }

    // Leap year & month-end normalization
    const marchBatch = addBatch(
      { productId: prod.value.id, quantity: 40, expiry: '03/2027' },
      TODAY,
      deps,
    );
    expect(marchBatch.ok).toBe(true);
    if (marchBatch.ok) {
      expect(marchBatch.value.expiryDate).toBe('2027-03-31');
      const editedBatch = editBatch(marchBatch.value.id, '02/2028', TODAY, deps);
      expect(editedBatch.ok).toBe(true);
      if (editedBatch.ok) {
        expect(editedBatch.value.expiryDate).toBe('2028-02-29');
      }
    }
  });
});

describe('stock movements & FEFO (FR4)', () => {
  it('sells FEFO across 2 batches, skips expired batch, and rejects oversized sales atomically', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const prod = addProduct(
      { name: 'Napa Extra', unit: 'strips', supplierId: sup.value.id },
      '2026-11-01',
      deps,
    );
    if (!prod.ok) throw new Error('Expected product');

    // Add a batch on 2026-11-01 that expires on 2026-11-30 (already expired on TODAY = 2026-12-02)
    const bExpired = addBatch(
      { productId: prod.value.id, quantity: 100, expiry: '2026-11-30' },
      '2026-11-01',
      deps,
    );
    const bEarly = addBatch(
      { productId: prod.value.id, quantity: 10, expiry: '2027-01-31' },
      TODAY,
      deps,
    );
    const bLate = addBatch(
      { productId: prod.value.id, quantity: 20, expiry: '2027-03-31' },
      TODAY,
      deps,
    );
    expect(bExpired.ok && bEarly.ok && bLate.ok).toBe(true);
    if (!bExpired.ok || !bEarly.ok || !bLate.ok) return;

    // Oversized sale (only 30 sellable, even though 100 expired exists) -> reject & change nothing
    const oversized = recordSale(
      { productId: prod.value.id, quantity: 31, date: TODAY },
      TODAY,
      deps,
    );
    expect(oversized.ok).toBe(false);
    expect(getSales(deps)).toHaveLength(0);
    expect(getBatchesForProduct(prod.value.id, deps).map((b) => b.quantity)).toEqual([
      100, 10, 20,
    ]);

    // Sell 15 -> 10 from 2027-01-31, 5 from 2027-03-31; expired stays untouched at 100
    const sale = recordSale(
      { productId: prod.value.id, quantity: 15, date: TODAY },
      TODAY,
      deps,
    );
    expect(sale.ok).toBe(true);
    const batchesAfter = getBatchesForProduct(prod.value.id, deps);
    expect(batchesAfter.find((b) => b.id === bExpired.value.id)?.quantity).toBe(100);
    expect(batchesAfter.find((b) => b.id === bEarly.value.id)?.quantity).toBe(0);
    expect(batchesAfter.find((b) => b.id === bLate.value.id)?.quantity).toBe(15);
    expect(getSales(deps)).toHaveLength(1);
    expect(getStockMovements(deps).filter((m) => m.type === 'sale')).toHaveLength(2);
  });

  it('merges receiveStock with same expiry and rejects returning more than batch quantity', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'Beximco', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const prod = addProduct(
      { name: 'Cough syrup', strength: '100ml', unit: 'bottles', supplierId: sup.value.id },
      TODAY,
      deps,
    );
    if (!prod.ok) throw new Error('Expected product');

    const r1 = receiveStock(
      { productId: prod.value.id, expiry: '12/2026', quantity: 6 },
      TODAY,
      deps,
    );
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.value.merged).toBe(false);
    expect(r1.value.batch.expiryDate).toBe('2026-12-31');

    const r2 = receiveStock(
      { productId: prod.value.id, expiry: '2026-12-31', quantity: 4 },
      TODAY,
      deps,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.value.merged).toBe(true);
    expect(r2.value.batch.quantity).toBe(10);
    expect(getBatchesForProduct(prod.value.id, deps)).toHaveLength(1);

    const badReturn = returnToSupplier(
      { batchId: r2.value.batch.id, quantity: 11 },
      TODAY,
      deps,
    );
    expect(badReturn.ok).toBe(false);

    const goodReturn = returnToSupplier(
      { batchId: r2.value.batch.id, quantity: 3 },
      TODAY,
      deps,
    );
    expect(goodReturn.ok).toBe(true);
    if (goodReturn.ok) {
      expect(goodReturn.value.batch.quantity).toBe(7);
    }
  });
});

describe('discount rules (FR6), sales speed (FR8), and Member 2 BatchRecord API', () => {
  it('enforces discount rules invariants', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'Square', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const prod = addProduct(
      { name: 'Seclo', strength: '20mg', unit: 'boxes', supplierId: sup.value.id },
      TODAY,
      deps,
    );
    if (!prod.ok) throw new Error('Expected product');

    expect(
      updateDiscountRule(
        prod.value.id,
        { discountAllowed: true, maxDiscountPercent: 0 },
        deps,
      ).ok,
    ).toBe(false);
    expect(
      updateDiscountRule(
        prod.value.id,
        { discountAllowed: true, maxDiscountPercent: 101 },
        deps,
      ).ok,
    ).toBe(false);
    expect(
      updateDiscountRule(
        prod.value.id,
        { discountAllowed: true, maxDiscountPercent: null },
        deps,
      ).ok,
    ).toBe(false);

    const enabled = updateDiscountRule(
      prod.value.id,
      { discountAllowed: true, maxDiscountPercent: 15 },
      deps,
    );
    expect(enabled.ok).toBe(true);
    if (enabled.ok) {
      expect(enabled.value.discountAllowed).toBe(true);
      expect(enabled.value.maxDiscountPercent).toBe(15);
    }

    const disabled = updateDiscountRule(
      prod.value.id,
      { discountAllowed: false, maxDiscountPercent: 15 },
      deps,
    );
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(disabled.value.discountAllowed).toBe(false);
      expect(disabled.value.maxDiscountPercent).toBeNull();
    }
  });

  it('calculates salesSpeed for null, new-product effective window, 0 outside window, and window changes', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const pNoSales = addProduct(
      { name: 'NoSales', unit: 'strips', supplierId: sup.value.id },
      '2026-01-01',
      deps,
    );
    const pNew = addProduct(
      { name: 'NewItem', unit: 'strips', supplierId: sup.value.id },
      '2026-11-01',
      deps,
    );
    const pOld = addProduct(
      { name: 'OldItem', unit: 'strips', supplierId: sup.value.id },
      '2026-01-01',
      deps,
    );
    if (!pNoSales.ok || !pNew.ok || !pOld.ok) throw new Error('Expected products');

    // No sales at all -> null
    expect(getSalesSpeed(pNoSales.value.id, TODAY, deps)).toBeNull();

    // New product first sold 5 days ago (2026-11-28 to 2026-12-02 inclusive = 5 days)
    addBatch(
      { productId: pNew.value.id, quantity: 100, expiry: '2027-06-30' },
      '2026-11-01',
      deps,
    );
    recordSale(
      { productId: pNew.value.id, quantity: 10, date: '2026-11-28' },
      TODAY,
      deps,
    );
    expect(getSalesSpeed(pNew.value.id, TODAY, deps)).toBe(2);

    // Old product: first sold 2026-09-01 (93 days span) and sold 12 on 2026-10-19 (44 days ago)
    addBatch(
      { productId: pOld.value.id, quantity: 100, expiry: '2027-06-30' },
      '2026-01-01',
      deps,
    );
    recordSale(
      { productId: pOld.value.id, quantity: 9, date: '2026-09-01' },
      TODAY,
      deps,
    );
    recordSale(
      { productId: pOld.value.id, quantity: 12, date: '2026-10-19' },
      TODAY,
      deps,
    );
    // 30-day window: 0 sales inside window -> speed = 0 (not null)
    expect(getSalesSpeed(pOld.value.id, TODAY, deps)).toBe(0);

    // 60-day window: 2026-10-19 is inside (12 / 60 = 0.2)
    const w60 = updateSettings({ salesWindowDays: 60 }, deps);
    expect(w60.ok).toBe(true);
    expect(getSalesSpeed(pOld.value.id, TODAY, deps)).toBe(0.2);

    // 90-day window: 2026-10-19 is inside, 2026-09-01 is outside (12 / 90 = 0.1333)
    const w90 = updateSettings({ salesWindowDays: 90 }, deps);
    expect(w90.ok).toBe(true);
    expect(getSalesSpeed(pOld.value.id, TODAY, deps)).toBe(0.1333);
  });

  it('builds Member 2 BatchRecord view and excludes quantity === 0 batches', () => {
    const deps = makeDeps();
    const sup = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    if (!sup.ok) throw new Error('Expected supplier');
    const prod = addProduct(
      {
        name: 'Napa Extra',
        strength: '500mg',
        unit: 'strips',
        supplierId: sup.value.id,
        costPrice: 12.5,
      },
      TODAY,
      deps,
    );
    if (!prod.ok) throw new Error('Expected product');
    updateDiscountRule(
      prod.value.id,
      { discountAllowed: true, maxDiscountPercent: 10 },
      deps,
    );

    const b1 = addBatch(
      { productId: prod.value.id, quantity: 10, expiry: '01/2027' },
      TODAY,
      deps,
    );
    const b2 = addBatch(
      { productId: prod.value.id, quantity: 40, expiry: '03/2027' },
      TODAY,
      deps,
    );
    expect(b1.ok && b2.ok).toBe(true);

    // Sell all 10 from b1 so b1 quantity becomes 0
    recordSale({ productId: prod.value.id, quantity: 10, date: TODAY }, TODAY, deps);

    const records = getBatchRecords(TODAY, deps);
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({
      productId: prod.value.id,
      productName: 'Napa Extra',
      strength: '500mg',
      unit: 'strips',
      batchId: b2.ok ? b2.value.id : '',
      quantity: 40,
      expiryDate: '2027-03-31',
      supplierId: sup.value.id,
      supplier: 'ACI',
      returnAccepted: true,
      returnCutoffDays: 90,
      discountAllowed: true,
      maxDiscountPercent: 10,
      costPrice: 12.5,
      salesSpeed: 10,
    });
  });
});

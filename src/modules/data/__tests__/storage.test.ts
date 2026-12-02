import { describe, expect, it } from 'vitest';
import {
  CORRUPT_STORAGE_KEY,
  MemoryStorageAdapter,
  STORAGE_KEY,
  loadState,
} from '../services/storage';
import { addSupplier, getSuppliers } from '../services/suppliersService';
import { addBatch, addProduct, recordSale } from '../services/registerService';

function createSeqIdGenerator(prefix = 'id'): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${n}`;
  };
}

describe('storage layer & atomicity', () => {
  it('recovers from corrupt JSON by backing up raw text and flagging warning', () => {
    const storage = new MemoryStorageAdapter();
    storage.setItem(STORAGE_KEY, '{not valid json!!!');

    const loaded = loadState(storage);
    expect(loaded.corruptWarning).toBe(true);
    expect(loaded.data.suppliers).toEqual([]);
    expect(loaded.data.products).toEqual([]);
    expect(loaded.data.settings.salesWindowDays).toBe(30);
    expect(storage.getItem(CORRUPT_STORAGE_KEY)).toBe('{not valid json!!!');
  });

  it('recovers from invalid schema shape without crashing', () => {
    const storage = new MemoryStorageAdapter();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ schemaVersion: 99, suppliers: 'bad' }),
    );

    const loaded = loadState(storage);
    expect(loaded.corruptWarning).toBe(true);
    expect(loaded.data.schemaVersion).toBe(1);
    expect(storage.getItem(CORRUPT_STORAGE_KEY)).not.toBeNull();
  });

  it('leaves storage completely unchanged when setItem throws (atomicity)', () => {
    const storage = new MemoryStorageAdapter();
    const deps = { storage, generateId: createSeqIdGenerator() };
    const today = '2026-12-02';

    const supRes = addSupplier(
      { name: 'ACI', returnAccepted: true, returnCutoffDays: 90 },
      deps,
    );
    expect(supRes.ok).toBe(true);
    if (!supRes.ok) return;

    const prodRes = addProduct(
      { name: 'Napa Extra', unit: 'strips', supplierId: supRes.value.id },
      today,
      deps,
    );
    expect(prodRes.ok).toBe(true);
    if (!prodRes.ok) return;

    const batchRes = addBatch(
      { productId: prodRes.value.id, quantity: 40, expiry: '03/2027' },
      today,
      deps,
    );
    expect(batchRes.ok).toBe(true);

    const snapshotBeforeFailure = storage.getItem(STORAGE_KEY);
    expect(snapshotBeforeFailure).not.toBeNull();

    // Simulate storage quota failure
    storage.throwOnSet = true;
    const failedSale = recordSale(
      { productId: prodRes.value.id, quantity: 10, date: today },
      today,
      deps,
    );
    expect(failedSale.ok).toBe(false);

    const failedSupplier = addSupplier(
      { name: 'Square', returnAccepted: true, returnCutoffDays: 60 },
      deps,
    );
    expect(failedSupplier.ok).toBe(false);

    storage.throwOnSet = false;
    expect(storage.getItem(STORAGE_KEY)).toBe(snapshotBeforeFailure);
    expect(getSuppliers(deps)).toHaveLength(1);
  });
});

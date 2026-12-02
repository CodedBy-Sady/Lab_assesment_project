import type { Batch } from '../../../shared/types/types';
import { compareDates, todayString } from '../utils/dates';
import { calculateSalesSpeed } from './salesSpeedService';
import { loadState, resolveDeps, type ServiceDeps } from './storage';

/**
 * Pure read returning Member 2's Batch view for every stored batch with quantity > 0,
 * enriched with product metadata, supplier return rules, discount rules, costPrice, and salesSpeed.
 */
export function getBatchRecords(
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Batch[] {
  const { storage } = resolveDeps(deps);
  const data = loadState(storage).data;

  const productById = new Map(data.products.map((p) => [p.id, p]));
  const supplierById = new Map(data.suppliers.map((s) => [s.id, s]));
  const speedCache = new Map<string, number | null>();

  const records: Batch[] = [];

  for (const batch of data.batches) {
    if (batch.quantity <= 0) {
      continue;
    }
    const product = productById.get(batch.productId);
    if (!product) {
      continue;
    }
    const supplier = supplierById.get(product.supplierId);
    if (!supplier) {
      continue;
    }

    let salesSpeed = speedCache.get(product.id);
    if (salesSpeed === undefined) {
      salesSpeed = calculateSalesSpeed(
        data.sales,
        product.id,
        data.settings.salesWindowDays,
        today,
      );
      speedCache.set(product.id, salesSpeed);
    }

    records.push({
      productId: product.id,
      productName: product.name,
      strength: product.strength,
      unit: product.unit,
      batchId: batch.id,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      supplierId: supplier.id,
      supplier: supplier.name,
      returnAccepted: supplier.returnAccepted,
      returnCutoffDays: supplier.returnCutoffDays,
      discountAllowed: product.discountAllowed,
      maxDiscountPercent: product.maxDiscountPercent,
      costPrice: product.costPrice,
      salesSpeed,
    });
  }

  records.sort((a, b) => compareDates(a.expiryDate, b.expiryDate));
  return records;
}

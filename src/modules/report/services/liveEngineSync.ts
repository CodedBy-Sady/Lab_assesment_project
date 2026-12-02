import {
  getBatchRecords,
  getProducts,
  getSalesSpeed,
  getSuppliers,
} from '../../data';
import { getBatches } from '../../data/services/registerService';
import { todayString } from '../../data/utils/dates';
import { evaluateInventory, type BatchDecision } from '../../engine';
import type { InventoryItem } from '../types/reportTypes';
import { apiRequest } from './apiClient';
import { formatSalesSpeedLabel, moduleBAdapter } from './moduleBAdapter';

let inFlightSync: Promise<void> | null = null;

function buildInventorySnapshot(
  today: string,
  decisions: readonly BatchDecision[],
  lost: readonly BatchDecision[],
): InventoryItem[] {
  const products = getProducts();
  const batches = getBatches();
  const suppliers = getSuppliers();

  const productById = new Map(products.map((p) => [p.id, p]));
  const supplierById = new Map(suppliers.map((s) => [s.id, s]));

  const riskByBatchId = new Map<string, BatchDecision>();
  for (const d of decisions) riskByBatchId.set(d.batchId, d);
  for (const l of lost) riskByBatchId.set(l.batchId, l);

  const speedByProduct = new Map<string, number | null>();
  const getSpeed = (productId: string): number | null => {
    if (!speedByProduct.has(productId)) {
      speedByProduct.set(productId, getSalesSpeed(productId, today));
    }
    return speedByProduct.get(productId) ?? null;
  };

  const items: InventoryItem[] = [];
  const productsWithBatches = new Set<string>();

  for (const batch of batches) {
    const product = productById.get(batch.productId);
    if (!product) continue;
    productsWithBatches.add(product.id);
    const supplier = supplierById.get(product.supplierId);
    const decision = riskByBatchId.get(batch.id);
    const isExpiredBatch = batch.expiryDate < today;

    let stockStatus: InventoryItem['stockStatus'];
    if (batch.quantity === 0) {
      stockStatus = 'Out of Stock';
    } else if (isExpiredBatch) {
      stockStatus = 'Expired';
    } else if (batch.quantity <= 5) {
      stockStatus = 'Low Stock';
    } else {
      stockStatus = 'In Stock';
    }

    const riskStatus = decision?.state ?? (isExpiredBatch ? 'Lost' : 'Safe');

    items.push({
      productId: product.id,
      sku: null,
      batchId: batch.id,
      productName: product.name,
      strength: product.strength,
      quantity: batch.quantity,
      unit: product.unit,
      expiryDate: batch.expiryDate,
      supplier: supplier?.name ?? 'Unknown',
      stockStatus,
      riskStatus,
      salesStatus: formatSalesSpeedLabel(getSpeed(product.id), product.unit),
      unitValue: product.costPrice,
    });
  }

  // Include products in Module A that don't yet have any batches
  for (const product of products) {
    if (productsWithBatches.has(product.id)) continue;
    const supplier = supplierById.get(product.supplierId);
    items.push({
      productId: product.id,
      sku: null,
      batchId: 'NO-BATCH',
      productName: product.name,
      strength: product.strength,
      quantity: 0,
      unit: product.unit,
      expiryDate: '',
      supplier: supplier?.name ?? 'Unknown',
      stockStatus: 'Out of Stock',
      riskStatus: 'Safe',
      salesStatus: formatSalesSpeedLabel(getSpeed(product.id), product.unit),
      unitValue: product.costPrice,
    });
  }

  return items;
}

/**
 * Synchronizes Member 1 (Module A) live inventory and Member 2 (Module B)
 * live risk evaluation into Module C's persistent backend store.
 */
export async function syncModuleABToBackend(): Promise<void> {
  if (inFlightSync) {
    return inFlightSync;
  }

  const run = async () => {
    const today = todayString();
    const cycleId = `CYCLE-${today}`;
    const batchRecords = getBatchRecords(today);
    const batchById = new Map(batchRecords.map((b) => [b.batchId, b]));

    const engineOutput = evaluateInventory(today);

    const decisions = engineOutput.decisions
      .filter((d) => d.needsDecisionToday)
      .map((d) =>
        moduleBAdapter.adaptEngineDecision(
          d,
          batchById.get(d.batchId),
          cycleId,
        ),
      );

    const watchItems = engineOutput.decisions
      .filter((d) => !d.needsDecisionToday)
      .map((d) => moduleBAdapter.adaptEngineWatch(d));

    const inventory = buildInventorySnapshot(
      today,
      engineOutput.decisions,
      engineOutput.lost,
    );

    await apiRequest('/api/module-b/snapshot', {
      method: 'POST',
      body: JSON.stringify({
        source: 'MODULE_AB_LIVE',
        cycleDate: today,
        cycleId,
        decisions,
        watchItems,
        inventory,
      }),
    });
  };

  inFlightSync = run().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

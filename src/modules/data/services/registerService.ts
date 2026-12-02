import type {
  Product,
  Result,
  SaleRecord,
  StockMovement,
  StoredBatch,
} from '../../../shared/types/types';
import { compareDates, isExpired, todayString } from '../utils/dates';
import { cleanOptionalText } from '../utils/text';
import { loadState, mutateState, resolveDeps, type ServiceDeps } from './storage';
import {
  isValidTodayParam,
  validateBatchAddInput,
  validateBatchEditInput,
  validateProductInput,
  validateReceiveStockInput,
  validateReturnToSupplierInput,
  validateSaleInput,
  type ProductInput,
} from './validation';

export function getProducts(deps?: Partial<ServiceDeps>): Product[] {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.products;
}

export function getBatches(deps?: Partial<ServiceDeps>): StoredBatch[] {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.batches;
}

export function getBatchesForProduct(
  productId: string,
  deps?: Partial<ServiceDeps>,
): StoredBatch[] {
  return getBatches(deps)
    .filter((b) => b.productId === productId)
    .sort((a, b) => compareDates(a.expiryDate, b.expiryDate));
}

export function getSales(deps?: Partial<ServiceDeps>): SaleRecord[] {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.sales;
}

export function getStockMovements(deps?: Partial<ServiceDeps>): StockMovement[] {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.movements;
}

export function addProduct(
  input: ProductInput,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<Product> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const validated = validateProductInput(
      input,
      current.suppliers,
      current.products,
    );
    if (!validated.ok) {
      return validated;
    }

    const created: Product = {
      id: generateId(),
      name: validated.value.name,
      strength: validated.value.strength,
      unit: validated.value.unit,
      supplierId: validated.value.supplierId,
      discountAllowed: false,
      maxDiscountPercent: null,
      costPrice: validated.value.costPrice,
      createdAt: today,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          products: [...current.products, created],
        },
        output: created,
      },
    };
  });
}

export function editProduct(
  productId: string,
  input: ProductInput,
  deps?: Partial<ServiceDeps>,
): Result<Product> {
  return mutateState(deps, (current) => {
    const existing = current.products.find((p) => p.id === productId);
    if (!existing) {
      return {
        ok: false,
        errors: [{ field: 'productId', message: 'Product not found.' }],
      };
    }

    const validated = validateProductInput(
      input,
      current.suppliers,
      current.products,
      productId,
    );
    if (!validated.ok) {
      return validated;
    }

    const updated: Product = {
      ...existing,
      name: validated.value.name,
      strength: validated.value.strength,
      unit: validated.value.unit,
      supplierId: validated.value.supplierId,
      costPrice: validated.value.costPrice,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          products: current.products.map((p) => (p.id === productId ? updated : p)),
        },
        output: updated,
      },
    };
  });
}

export interface AddBatchInput {
  productId: string;
  quantity: number;
  expiry: string | number | Date;
}

export function addBatch(
  input: AddBatchInput,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<StoredBatch> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const validated = validateBatchAddInput(
      input,
      current.products,
      current.batches,
      today,
    );
    if (!validated.ok) {
      return validated;
    }

    const created: StoredBatch = {
      id: generateId(),
      productId: validated.value.productId,
      quantity: validated.value.quantity,
      expiryDate: validated.value.expiryDate,
      createdAt: today,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          batches: [...current.batches, created],
        },
        output: created,
      },
    };
  });
}

export function editBatch(
  batchId: string,
  expiry: string | number | Date,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<StoredBatch> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current) => {
    const validated = validateBatchEditInput(
      batchId,
      expiry,
      current.batches,
      today,
    );
    if (!validated.ok) {
      return validated;
    }

    const updated: StoredBatch = {
      ...validated.value.batch,
      expiryDate: validated.value.expiryDate,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          batches: current.batches.map((b) => (b.id === batchId ? updated : b)),
        },
        output: updated,
      },
    };
  });
}

export interface RecordSaleInput {
  productId: string;
  quantity: number;
  date?: string;
  note?: string | null;
}

export interface RecordSaleOutput {
  sale: SaleRecord;
  movements: StockMovement[];
}

export function recordSale(
  input: RecordSaleInput,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<RecordSaleOutput> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const validated = validateSaleInput(
      input,
      current.products,
      current.batches,
      today,
    );
    if (!validated.ok) {
      return validated;
    }

    const sellable = current.batches
      .filter(
        (b) =>
          b.productId === validated.value.productId &&
          b.quantity > 0 &&
          !isExpired(b.expiryDate, today),
      )
      .sort((a, b) => {
        const expCmp = compareDates(a.expiryDate, b.expiryDate);
        if (expCmp !== 0) return expCmp;
        const createdCmp = compareDates(a.createdAt, b.createdAt);
        if (createdCmp !== 0) return createdCmp;
        return a.id.localeCompare(b.id);
      });

    let remaining = validated.value.quantity;
    const deductions = new Map<string, number>();
    const newMovements: StockMovement[] = [];
    const note = cleanOptionalText(input.note);

    for (const batch of sellable) {
      if (remaining <= 0) break;
      const take = Math.min(batch.quantity, remaining);
      deductions.set(batch.id, take);
      remaining -= take;
      newMovements.push({
        id: generateId(),
        productId: validated.value.productId,
        batchId: batch.id,
        type: 'sale',
        quantity: take,
        date: validated.value.date,
        note,
      });
    }

    const updatedBatches = current.batches.map((batch) => {
      const take = deductions.get(batch.id);
      if (take === undefined) return batch;
      return {
        ...batch,
        quantity: batch.quantity - take,
      };
    });

    const sale: SaleRecord = {
      id: generateId(),
      productId: validated.value.productId,
      quantity: validated.value.quantity,
      date: validated.value.date,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          batches: updatedBatches,
          sales: [...current.sales, sale],
          movements: [...current.movements, ...newMovements],
        },
        output: {
          sale,
          movements: newMovements,
        },
      },
    };
  });
}

export interface ReceiveStockInput {
  productId: string;
  expiry: string | number | Date;
  quantity: number;
  date?: string;
  note?: string | null;
}

export interface ReceiveStockOutput {
  batch: StoredBatch;
  movement: StockMovement;
  merged: boolean;
}

export function receiveStock(
  input: ReceiveStockInput,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<ReceiveStockOutput> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const validated = validateReceiveStockInput(input, current.products, today);
    if (!validated.ok) {
      return validated;
    }

    const existing = current.batches.find(
      (b) =>
        b.productId === validated.value.productId &&
        b.expiryDate === validated.value.expiryDate,
    );

    const note = cleanOptionalText(input.note);
    let targetBatch: StoredBatch;
    let updatedBatches: StoredBatch[];
    let merged: boolean;

    if (existing) {
      merged = true;
      targetBatch = {
        ...existing,
        quantity: existing.quantity + validated.value.quantity,
      };
      updatedBatches = current.batches.map((b) =>
        b.id === existing.id ? targetBatch : b,
      );
    } else {
      merged = false;
      targetBatch = {
        id: generateId(),
        productId: validated.value.productId,
        quantity: validated.value.quantity,
        expiryDate: validated.value.expiryDate,
        createdAt: today,
      };
      updatedBatches = [...current.batches, targetBatch];
    }

    const movement: StockMovement = {
      id: generateId(),
      productId: validated.value.productId,
      batchId: targetBatch.id,
      type: 'receive',
      quantity: validated.value.quantity,
      date: validated.value.date,
      note,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          batches: updatedBatches,
          movements: [...current.movements, movement],
        },
        output: {
          batch: targetBatch,
          movement,
          merged,
        },
      },
    };
  });
}

export interface ReturnToSupplierInput {
  batchId: string;
  quantity: number;
  date?: string;
  note?: string | null;
}

export interface ReturnToSupplierOutput {
  batch: StoredBatch;
  movement: StockMovement;
}

export function returnToSupplier(
  input: ReturnToSupplierInput,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<ReturnToSupplierOutput> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const validated = validateReturnToSupplierInput(
      input,
      current.batches,
      today,
    );
    if (!validated.ok) {
      return validated;
    }

    const updatedBatch: StoredBatch = {
      ...validated.value.batch,
      quantity: validated.value.batch.quantity - validated.value.quantity,
    };

    const movement: StockMovement = {
      id: generateId(),
      productId: updatedBatch.productId,
      batchId: updatedBatch.id,
      type: 'return',
      quantity: validated.value.quantity,
      date: validated.value.date,
      note: cleanOptionalText(input.note),
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          batches: current.batches.map((b) =>
            b.id === updatedBatch.id ? updatedBatch : b,
          ),
          movements: [...current.movements, movement],
        },
        output: {
          batch: updatedBatch,
          movement,
        },
      },
    };
  });
}

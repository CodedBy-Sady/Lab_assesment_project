import type {
  PharmacyShelfData,
  Product,
  Result,
  SaleRecord,
  Settings,
  StockMovement,
  StoredBatch,
  Supplier,
} from '../../../shared/types/types';
import { isValidDateString } from '../utils/dates';

export const STORAGE_KEY = 'pharmacyShelf.v1';
export const CORRUPT_STORAGE_KEY = 'pharmacyShelf.v1.corrupt';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class LocalStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    return window.localStorage.getItem(key);
  }

  setItem(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }

  removeItem(key: string): void {
    window.localStorage.removeItem(key);
  }
}

export class MemoryStorageAdapter implements StorageAdapter {
  private store = new Map<string, string>();
  public throwOnSet = false;

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.throwOnSet) {
      throw new Error('QuotaExceededError: simulated storage write failure');
    }
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

export interface ServiceDeps {
  storage: StorageAdapter;
  generateId: () => string;
}

export function createEmptyState(): PharmacyShelfData {
  return {
    schemaVersion: 1,
    suppliers: [],
    products: [],
    batches: [],
    sales: [],
    movements: [],
    settings: {
      salesWindowDays: 30,
    },
  };
}

export function getDefaultStorage(): StorageAdapter {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return new LocalStorageAdapter();
  }
  return new MemoryStorageAdapter();
}

export function defaultGenerateId(): string {
  return crypto.randomUUID();
}

export function resolveDeps(deps?: Partial<ServiceDeps>): ServiceDeps {
  return {
    storage: deps?.storage ?? getDefaultStorage(),
    generateId: deps?.generateId ?? defaultGenerateId,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isValidSupplierShape(item: unknown): item is Supplier {
  if (!isRecord(item)) return false;
  if (!isNonEmptyString(item.id) || !isNonEmptyString(item.name)) return false;
  if (typeof item.returnAccepted !== 'boolean') return false;
  if (item.returnAccepted) {
    return (
      typeof item.returnCutoffDays === 'number' &&
      Number.isInteger(item.returnCutoffDays) &&
      item.returnCutoffDays >= 0 &&
      item.returnCutoffDays <= 730
    );
  }
  return item.returnCutoffDays === null;
}

function isValidProductShape(item: unknown): item is Product {
  if (!isRecord(item)) return false;
  if (
    !isNonEmptyString(item.id) ||
    !isNonEmptyString(item.name) ||
    !isNullableString(item.strength) ||
    !isNonEmptyString(item.unit) ||
    !isNonEmptyString(item.supplierId) ||
    !isNonEmptyString(item.createdAt)
  ) {
    return false;
  }
  if (typeof item.discountAllowed !== 'boolean') return false;
  if (item.discountAllowed) {
    if (
      typeof item.maxDiscountPercent !== 'number' ||
      !Number.isFinite(item.maxDiscountPercent) ||
      item.maxDiscountPercent <= 0 ||
      item.maxDiscountPercent > 100
    ) {
      return false;
    }
  } else if (item.maxDiscountPercent !== null) {
    return false;
  }
  if (item.costPrice !== null) {
    if (
      typeof item.costPrice !== 'number' ||
      !Number.isFinite(item.costPrice) ||
      item.costPrice < 0
    ) {
      return false;
    }
  }
  return true;
}

function isValidBatchShape(item: unknown): item is StoredBatch {
  if (!isRecord(item)) return false;
  if (
    !isNonEmptyString(item.id) ||
    !isNonEmptyString(item.productId) ||
    !isNonEmptyString(item.createdAt)
  ) {
    return false;
  }
  if (
    typeof item.quantity !== 'number' ||
    !Number.isInteger(item.quantity) ||
    item.quantity < 0
  ) {
    return false;
  }
  return typeof item.expiryDate === 'string' && isValidDateString(item.expiryDate);
}

function isValidSaleShape(item: unknown): item is SaleRecord {
  if (!isRecord(item)) return false;
  if (!isNonEmptyString(item.id) || !isNonEmptyString(item.productId)) return false;
  if (
    typeof item.quantity !== 'number' ||
    !Number.isInteger(item.quantity) ||
    item.quantity <= 0
  ) {
    return false;
  }
  return typeof item.date === 'string' && isValidDateString(item.date);
}

function isValidMovementShape(item: unknown): item is StockMovement {
  if (!isRecord(item)) return false;
  if (!isNonEmptyString(item.id) || !isNonEmptyString(item.productId)) return false;
  if (!isNullableString(item.batchId) || !isNullableString(item.note)) return false;
  if (item.type !== 'sale' && item.type !== 'receive' && item.type !== 'return') {
    return false;
  }
  if (
    typeof item.quantity !== 'number' ||
    !Number.isInteger(item.quantity) ||
    item.quantity <= 0
  ) {
    return false;
  }
  return typeof item.date === 'string' && isValidDateString(item.date);
}

function isValidSettingsShape(item: unknown): item is Settings {
  if (!isRecord(item)) return false;
  return (
    item.salesWindowDays === 30 ||
    item.salesWindowDays === 60 ||
    item.salesWindowDays === 90
  );
}

export function isValidPharmacyShelfData(value: unknown): value is PharmacyShelfData {
  if (!isRecord(value)) return false;
  if (value.schemaVersion !== 1) return false;
  if (
    !Array.isArray(value.suppliers) ||
    !Array.isArray(value.products) ||
    !Array.isArray(value.batches) ||
    !Array.isArray(value.sales) ||
    !Array.isArray(value.movements)
  ) {
    return false;
  }
  if (!isValidSettingsShape(value.settings)) return false;
  return (
    value.suppliers.every(isValidSupplierShape) &&
    value.products.every(isValidProductShape) &&
    value.batches.every(isValidBatchShape) &&
    value.sales.every(isValidSaleShape) &&
    value.movements.every(isValidMovementShape)
  );
}

export interface LoadedState {
  data: PharmacyShelfData;
  corruptWarning: boolean;
}

/**
 * Loads persisted state. If stored JSON is corrupt or invalid shape, copies raw text
 * to `pharmacyShelf.v1.corrupt`, starts empty, and returns `corruptWarning: true`.
 */
export function loadState(storage: StorageAdapter = getDefaultStorage()): LoadedState {
  let raw: string | null = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { data: createEmptyState(), corruptWarning: false };
  }

  const hasExistingCorruptBackup = safeGetItem(storage, CORRUPT_STORAGE_KEY) !== null;

  if (raw === null) {
    return {
      data: createEmptyState(),
      corruptWarning: hasExistingCorruptBackup,
    };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValidPharmacyShelfData(parsed)) {
      return {
        data: parsed,
        corruptWarning: hasExistingCorruptBackup,
      };
    }
  } catch {
    // Fall through to corrupt handling
  }

  // Backup corrupt payload and start empty without crashing
  try {
    storage.setItem(CORRUPT_STORAGE_KEY, raw);
  } catch {
    // Ignore backup write failure if storage is full
  }
  return {
    data: createEmptyState(),
    corruptWarning: true,
  };
}

function safeGetItem(storage: StorageAdapter, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function dismissCorruptWarning(
  storage: StorageAdapter = getDefaultStorage(),
): void {
  try {
    storage.removeItem(CORRUPT_STORAGE_KEY);
  } catch {
    // Ignore storage removal failure
  }
}

export function hasCorruptStorageWarning(
  storage: StorageAdapter = getDefaultStorage(),
): boolean {
  return loadState(storage).corruptWarning;
}

/**
 * Atomically computes a validated next state and persists it once.
 * If validation fails or setItem throws, state in storage remains unchanged.
 */
export function mutateState<T>(
  deps: Partial<ServiceDeps> | undefined,
  updater: (current: PharmacyShelfData, generateId: () => string) => Result<{
    nextState: PharmacyShelfData;
    output: T;
  }>,
): Result<T> {
  const { storage, generateId } = resolveDeps(deps);
  const { data: current } = loadState(storage);

  const updateResult = updater(current, generateId);
  if (!updateResult.ok) {
    return updateResult;
  }

  const { nextState, output } = updateResult.value;
  if (!isValidPharmacyShelfData(nextState)) {
    return {
      ok: false,
      errors: [
        {
          field: 'storage',
          message: 'Internal validation failed for updated state.',
        },
      ],
    };
  }

  try {
    const serialized = JSON.stringify(nextState);
    storage.setItem(STORAGE_KEY, serialized);
  } catch {
    return {
      ok: false,
      errors: [
        {
          field: 'storage',
          message:
            'Unable to save changes to browser storage (quota exceeded or storage unavailable).',
        },
      ],
    };
  }

  return { ok: true, value: output };
}

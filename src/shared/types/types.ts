export type State = 'Safe' | 'Watch' | 'ActToday' | 'DiscountOnly' | 'Lost';

export interface Supplier {
  id: string;
  name: string;
  returnAccepted: boolean;
  returnCutoffDays: number | null;
}

export interface Product {
  id: string;
  name: string;
  strength: string | null;
  unit: string;
  supplierId: string;
  discountAllowed: boolean;
  maxDiscountPercent: number | null;
  costPrice: number | null;
  createdAt: string;
}

export interface StoredBatch {
  id: string;
  productId: string;
  quantity: number;
  expiryDate: string;
  createdAt: string;
}

export interface SaleRecord {
  id: string;
  productId: string;
  quantity: number;
  date: string;
}

export type StockMovementType = 'sale' | 'receive' | 'return';

export interface StockMovement {
  id: string;
  productId: string;
  batchId: string | null;
  type: StockMovementType;
  quantity: number;
  date: string;
  note: string | null;
}

export type SalesWindowDays = 30 | 60 | 90;

export interface Settings {
  salesWindowDays: SalesWindowDays;
}

export interface ValidationError {
  field: string;
  message: string;
}

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ValidationError[] };

export interface PharmacyShelfData {
  schemaVersion: 1;
  suppliers: Supplier[];
  products: Product[];
  batches: StoredBatch[];
  sales: SaleRecord[];
  movements: StockMovement[];
  settings: Settings;
}

export interface Batch {
  productId: string;
  productName: string;
  strength: string | null;
  unit: string;
  batchId: string;
  quantity: number;
  expiryDate: string;
  supplierId: string;
  supplier: string;
  returnAccepted: boolean;
  returnCutoffDays: number | null;
  discountAllowed: boolean;
  maxDiscountPercent: number | null;
  costPrice: number | null;
  salesSpeed: number | null;
}

export type BatchRecord = Batch;

export interface Alert {
  productName: string;
  batchId: string;
  quantity: number;
  expiryDate: string;
  state: State;
  reason: string;
  options: string[];
  deadline: string;
  valueAtRisk: number;
  priorityRank: number;
}

export interface Decision {
  batchId: string;
  decision: 'returned' | 'discounted' | 'dismissed' | 'snoozed';
  date: string;
}

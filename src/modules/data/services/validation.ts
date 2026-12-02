import type {
  Product,
  Result,
  SalesWindowDays,
  StoredBatch,
  Supplier,
  ValidationError,
} from '../../../shared/types/types';
import {
  compareDates,
  isExpired,
  isValidDateString,
  parseExpiryInput,
  parseSaleDateInput,
} from '../utils/dates';
import {
  cleanOptionalText,
  cleanText,
  normalizeOptionalText,
  normalizeText,
} from '../utils/text';

export const MAX_NAME_LENGTH = 120;
export const MAX_UNIT_LENGTH = 40;
export const MAX_STRENGTH_LENGTH = 60;
export const MAX_RETURN_CUTOFF_DAYS = 730;

export interface SupplierInput {
  name: string;
  returnAccepted: boolean;
  returnCutoffDays: number | null | undefined;
}

export interface ValidatedSupplierInput {
  name: string;
  returnAccepted: boolean;
  returnCutoffDays: number | null;
}

export interface ProductInput {
  name: string;
  strength?: string | null;
  unit: string;
  supplierId: string;
  costPrice?: number | string | null;
}

export interface ValidatedProductInput {
  name: string;
  strength: string | null;
  unit: string;
  supplierId: string;
  costPrice: number | null;
}

export interface DiscountRuleInput {
  discountAllowed: boolean;
  maxDiscountPercent: number | string | null | undefined;
}

export interface ValidatedDiscountRuleInput {
  discountAllowed: boolean;
  maxDiscountPercent: number | null;
}

export function productCompositeKey(
  name: string,
  strength: string | null | undefined,
  supplierId: string,
): string {
  return `${normalizeText(name)}|${normalizeOptionalText(strength)}|${supplierId}`;
}

export function validatePositiveInteger(
  value: unknown,
  field: string,
  label: string,
): Result<number> {
  if (value === null || value === undefined || value === '') {
    return {
      ok: false,
      errors: [{ field, message: `${label} is required.` }],
    };
  }
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(num)) {
    return {
      ok: false,
      errors: [{ field, message: `${label} must be a valid number.` }],
    };
  }
  if (!Number.isInteger(num)) {
    return {
      ok: false,
      errors: [{ field, message: `${label} must be a whole number.` }],
    };
  }
  if (num <= 0) {
    return {
      ok: false,
      errors: [{ field, message: `${label} must be greater than 0.` }],
    };
  }
  return { ok: true, value: num };
}

export function validateCostPrice(
  value: number | string | null | undefined,
): Result<number | null> {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return { ok: true, value: null };
    }
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return {
        ok: false,
        errors: [
          {
            field: 'costPrice',
            message: 'Cost price must be a valid non-negative number.',
          },
        ],
      };
    }
    const decimalPart = trimmed.split('.')[1];
    if (decimalPart && decimalPart.length > 2) {
      return {
        ok: false,
        errors: [
          {
            field: 'costPrice',
            message: 'Cost price can have at most 2 decimal places.',
          },
        ],
      };
    }
  }

  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(num)) {
    return {
      ok: false,
      errors: [{ field: 'costPrice', message: 'Cost price must be a valid number.' }],
    };
  }
  if (num < 0) {
    return {
      ok: false,
      errors: [{ field: 'costPrice', message: 'Cost price cannot be negative.' }],
    };
  }
  if (Math.abs(num * 100 - Math.round(num * 100)) > 1e-6) {
    return {
      ok: false,
      errors: [
        {
          field: 'costPrice',
          message: 'Cost price can have at most 2 decimal places.',
        },
      ],
    };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

export function validateSupplierInput(
  input: SupplierInput,
  existingSuppliers: readonly Supplier[],
  excludeSupplierId?: string,
): Result<ValidatedSupplierInput> {
  const errors: ValidationError[] = [];
  const cleanedName = cleanText(input.name ?? '');

  if (cleanedName.length === 0) {
    errors.push({ field: 'name', message: 'Supplier name is required.' });
  } else if (cleanedName.length > MAX_NAME_LENGTH) {
    errors.push({
      field: 'name',
      message: `Supplier name must be ${MAX_NAME_LENGTH} characters or fewer.`,
    });
  } else {
    const norm = normalizeText(cleanedName);
    const duplicate = existingSuppliers.some(
      (s) => s.id !== excludeSupplierId && normalizeText(s.name) === norm,
    );
    if (duplicate) {
      errors.push({
        field: 'name',
        message: `Supplier "${cleanedName}" already exists.`,
      });
    }
  }

  let cutoff: number | null = null;
  if (input.returnAccepted) {
    if (input.returnCutoffDays === null || input.returnCutoffDays === undefined) {
      errors.push({
        field: 'returnCutoffDays',
        message: 'Return cutoff days is required when returns are accepted.',
      });
    } else if (
      typeof input.returnCutoffDays !== 'number' ||
      !Number.isFinite(input.returnCutoffDays)
    ) {
      errors.push({
        field: 'returnCutoffDays',
        message: 'Return cutoff days must be a valid number.',
      });
    } else if (!Number.isInteger(input.returnCutoffDays)) {
      errors.push({
        field: 'returnCutoffDays',
        message: 'Return cutoff days must be a whole number.',
      });
    } else if (
      input.returnCutoffDays < 0 ||
      input.returnCutoffDays > MAX_RETURN_CUTOFF_DAYS
    ) {
      errors.push({
        field: 'returnCutoffDays',
        message: `Return cutoff days must be between 0 and ${MAX_RETURN_CUTOFF_DAYS}.`,
      });
    } else {
      cutoff = input.returnCutoffDays;
    }
  } else {
    cutoff = null;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      name: cleanedName,
      returnAccepted: input.returnAccepted,
      returnCutoffDays: cutoff,
    },
  };
}

export function validateProductInput(
  input: ProductInput,
  suppliers: readonly Supplier[],
  existingProducts: readonly Product[],
  excludeProductId?: string,
): Result<ValidatedProductInput> {
  const errors: ValidationError[] = [];

  const cleanedName = cleanText(input.name ?? '');
  if (cleanedName.length === 0) {
    errors.push({ field: 'name', message: 'Product name is required.' });
  } else if (cleanedName.length > MAX_NAME_LENGTH) {
    errors.push({
      field: 'name',
      message: `Product name must be ${MAX_NAME_LENGTH} characters or fewer.`,
    });
  }

  const cleanedStrength = cleanOptionalText(input.strength);
  if (cleanedStrength !== null && cleanedStrength.length > MAX_STRENGTH_LENGTH) {
    errors.push({
      field: 'strength',
      message: `Strength must be ${MAX_STRENGTH_LENGTH} characters or fewer.`,
    });
  }

  const cleanedUnit = cleanText(input.unit ?? '');
  if (cleanedUnit.length === 0) {
    errors.push({ field: 'unit', message: 'Unit is required (e.g. strips, boxes).' });
  } else if (cleanedUnit.length > MAX_UNIT_LENGTH) {
    errors.push({
      field: 'unit',
      message: `Unit must be ${MAX_UNIT_LENGTH} characters or fewer.`,
    });
  }

  const supplierId = (input.supplierId ?? '').trim();
  const supplierExists = suppliers.some((s) => s.id === supplierId);
  if (supplierId.length === 0) {
    errors.push({ field: 'supplierId', message: 'Supplier is required.' });
  } else if (!supplierExists) {
    errors.push({
      field: 'supplierId',
      message: 'Selected supplier does not exist.',
    });
  }

  const costResult = validateCostPrice(input.costPrice);
  let validatedCost: number | null = null;
  if (!costResult.ok) {
    errors.push(...costResult.errors);
  } else {
    validatedCost = costResult.value;
  }

  if (cleanedName.length > 0 && supplierExists) {
    const key = productCompositeKey(cleanedName, cleanedStrength, supplierId);
    const duplicate = existingProducts.some(
      (p) =>
        p.id !== excludeProductId &&
        productCompositeKey(p.name, p.strength, p.supplierId) === key,
    );
    if (duplicate) {
      errors.push({
        field: 'name',
        message: 'A product with the same name, strength, and supplier already exists.',
      });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      name: cleanedName,
      strength: cleanedStrength,
      unit: cleanedUnit,
      supplierId,
      costPrice: validatedCost,
    },
  };
}

export function validateDiscountRuleInput(
  input: DiscountRuleInput,
): Result<ValidatedDiscountRuleInput> {
  if (!input.discountAllowed) {
    return {
      ok: true,
      value: {
        discountAllowed: false,
        maxDiscountPercent: null,
      },
    };
  }

  const raw = input.maxDiscountPercent;
  if (raw === null || raw === undefined || raw === '') {
    return {
      ok: false,
      errors: [
        {
          field: 'maxDiscountPercent',
          message: 'Maximum discount % is required when discount is allowed.',
        },
      ],
    };
  }

  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num)) {
    return {
      ok: false,
      errors: [
        {
          field: 'maxDiscountPercent',
          message: 'Maximum discount % must be a valid number.',
        },
      ],
    };
  }

  if (num <= 0 || num > 100) {
    return {
      ok: false,
      errors: [
        {
          field: 'maxDiscountPercent',
          message: 'Maximum discount % must be greater than 0 and at most 100.',
        },
      ],
    };
  }

  return {
    ok: true,
    value: {
      discountAllowed: true,
      maxDiscountPercent: num,
    },
  };
}

export function validateExpiryNotPast(
  expiryInput: string | number | Date,
  today: string,
): Result<string> {
  const parsed = parseExpiryInput(expiryInput);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: [{ field: 'expiryDate', message: parsed.message }],
    };
  }
  if (isExpired(parsed.value, today)) {
    return {
      ok: false,
      errors: [
        {
          field: 'expiryDate',
          message: `Expiry date (${parsed.value}) cannot be in the past (before ${today}).`,
        },
      ],
    };
  }
  return { ok: true, value: parsed.value };
}

export function validateBatchAddInput(
  input: { productId: string; quantity: unknown; expiry: string | number | Date },
  products: readonly Product[],
  existingBatches: readonly StoredBatch[],
  today: string,
): Result<{ productId: string; quantity: number; expiryDate: string }> {
  const errors: ValidationError[] = [];

  const productExists = products.some((p) => p.id === input.productId);
  if (!input.productId.trim()) {
    errors.push({ field: 'productId', message: 'Product is required.' });
  } else if (!productExists) {
    errors.push({ field: 'productId', message: 'Product does not exist.' });
  }

  const qtyResult = validatePositiveInteger(input.quantity, 'quantity', 'Quantity');
  if (!qtyResult.ok) {
    errors.push(...qtyResult.errors);
  }

  const expiryResult = validateExpiryNotPast(input.expiry, today);
  if (!expiryResult.ok) {
    errors.push(...expiryResult.errors);
  }

  if (productExists && expiryResult.ok) {
    const duplicate = existingBatches.some(
      (b) => b.productId === input.productId && b.expiryDate === expiryResult.value,
    );
    if (duplicate) {
      errors.push({
        field: 'expiryDate',
        message: `A batch with expiry ${expiryResult.value} already exists for this product. Use "Receive stock" instead.`,
      });
    }
  }

  if (errors.length > 0 || !qtyResult.ok || !expiryResult.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      productId: input.productId,
      quantity: qtyResult.value,
      expiryDate: expiryResult.value,
    },
  };
}

export function validateBatchEditInput(
  batchId: string,
  expiryInput: string | number | Date,
  existingBatches: readonly StoredBatch[],
  today: string,
): Result<{ batch: StoredBatch; expiryDate: string }> {
  const batch = existingBatches.find((b) => b.id === batchId);
  if (!batch) {
    return {
      ok: false,
      errors: [{ field: 'batchId', message: 'Batch not found.' }],
    };
  }

  const expiryResult = validateExpiryNotPast(expiryInput, today);
  if (!expiryResult.ok) {
    return expiryResult;
  }

  const duplicate = existingBatches.some(
    (b) =>
      b.id !== batchId &&
      b.productId === batch.productId &&
      b.expiryDate === expiryResult.value,
  );
  if (duplicate) {
    return {
      ok: false,
      errors: [
        {
          field: 'expiryDate',
          message: `Another batch for this product already has expiry ${expiryResult.value}.`,
        },
      ],
    };
  }

  return {
    ok: true,
    value: { batch, expiryDate: expiryResult.value },
  };
}

export function validateDateNotFuture(
  dateInput: string | number | Date,
  today: string,
  field = 'date',
): Result<string> {
  const parsed = parseSaleDateInput(dateInput);
  if (!parsed.ok) {
    return { ok: false, errors: [{ field, message: parsed.message }] };
  }
  if (compareDates(parsed.value, today) > 0) {
    return {
      ok: false,
      errors: [
        {
          field,
          message: `Date (${parsed.value}) cannot be in the future (after ${today}).`,
        },
      ],
    };
  }
  return { ok: true, value: parsed.value };
}

export function validateSaleInput(
  input: { productId: string; quantity: unknown; date?: string },
  products: readonly Product[],
  batches: readonly StoredBatch[],
  today: string,
): Result<{ productId: string; quantity: number; date: string }> {
  const errors: ValidationError[] = [];

  const productExists = products.some((p) => p.id === input.productId);
  if (!input.productId.trim()) {
    errors.push({ field: 'productId', message: 'Product is required.' });
  } else if (!productExists) {
    errors.push({ field: 'productId', message: 'Product does not exist.' });
  }

  const qtyResult = validatePositiveInteger(input.quantity, 'quantity', 'Sale quantity');
  if (!qtyResult.ok) {
    errors.push(...qtyResult.errors);
  }

  const rawDate = input.date ?? today;
  const dateResult = validateDateNotFuture(rawDate, today, 'date');
  if (!dateResult.ok) {
    errors.push(...dateResult.errors);
  }

  if (productExists && qtyResult.ok) {
    const sellableTotal = batches
      .filter(
        (b) =>
          b.productId === input.productId &&
          b.quantity > 0 &&
          !isExpired(b.expiryDate, today),
      )
      .reduce((sum, b) => sum + b.quantity, 0);

    if (sellableTotal < qtyResult.value) {
      errors.push({
        field: 'quantity',
        message: `Insufficient non-expired stock (available: ${sellableTotal}, requested: ${qtyResult.value}).`,
      });
    }
  }

  if (errors.length > 0 || !qtyResult.ok || !dateResult.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      productId: input.productId,
      quantity: qtyResult.value,
      date: dateResult.value,
    },
  };
}

export function validateReceiveStockInput(
  input: {
    productId: string;
    expiry: string | number | Date;
    quantity: unknown;
    date?: string;
  },
  products: readonly Product[],
  today: string,
): Result<{ productId: string; expiryDate: string; quantity: number; date: string }> {
  const errors: ValidationError[] = [];

  const productExists = products.some((p) => p.id === input.productId);
  if (!input.productId.trim()) {
    errors.push({ field: 'productId', message: 'Product is required.' });
  } else if (!productExists) {
    errors.push({ field: 'productId', message: 'Product does not exist.' });
  }

  const qtyResult = validatePositiveInteger(
    input.quantity,
    'quantity',
    'Receive quantity',
  );
  if (!qtyResult.ok) {
    errors.push(...qtyResult.errors);
  }

  const expiryResult = validateExpiryNotPast(input.expiry, today);
  if (!expiryResult.ok) {
    errors.push(...expiryResult.errors);
  }

  const rawDate = input.date ?? today;
  const dateResult = validateDateNotFuture(rawDate, today, 'date');
  if (!dateResult.ok) {
    errors.push(...dateResult.errors);
  }

  if (errors.length > 0 || !qtyResult.ok || !expiryResult.ok || !dateResult.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      productId: input.productId,
      expiryDate: expiryResult.value,
      quantity: qtyResult.value,
      date: dateResult.value,
    },
  };
}

export function validateReturnToSupplierInput(
  input: { batchId: string; quantity: unknown; date?: string },
  batches: readonly StoredBatch[],
  today: string,
): Result<{ batch: StoredBatch; quantity: number; date: string }> {
  const errors: ValidationError[] = [];

  const batch = batches.find((b) => b.id === input.batchId);
  if (!input.batchId.trim()) {
    errors.push({ field: 'batchId', message: 'Batch is required.' });
  } else if (!batch) {
    errors.push({ field: 'batchId', message: 'Batch does not exist.' });
  }

  const qtyResult = validatePositiveInteger(input.quantity, 'quantity', 'Return quantity');
  if (!qtyResult.ok) {
    errors.push(...qtyResult.errors);
  } else if (batch && qtyResult.value > batch.quantity) {
    errors.push({
      field: 'quantity',
      message: `Cannot return ${qtyResult.value} units; batch only has ${batch.quantity} in stock.`,
    });
  }

  const rawDate = input.date ?? today;
  const dateResult = validateDateNotFuture(rawDate, today, 'date');
  if (!dateResult.ok) {
    errors.push(...dateResult.errors);
  }

  if (errors.length > 0 || !batch || !qtyResult.ok || !dateResult.ok) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      batch,
      quantity: qtyResult.value,
      date: dateResult.value,
    },
  };
}

export function validateSalesWindowDays(value: unknown): Result<SalesWindowDays> {
  if (value === 30 || value === 60 || value === 90) {
    return { ok: true, value };
  }
  return {
    ok: false,
    errors: [
      {
        field: 'salesWindowDays',
        message: 'Sales window must be 30, 60, or 90 days.',
      },
    ],
  };
}

export function isValidTodayParam(today: string): boolean {
  return isValidDateString(today);
}

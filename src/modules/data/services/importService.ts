import type {
  Product,
  Result,
  SaleRecord,
  StoredBatch,
} from '../../../shared/types/types';
import { todayString } from '../utils/dates';
import { cleanOptionalText, cleanText, normalizeOptionalText, normalizeText } from '../utils/text';
import {
  cellToTrimmedString,
  isRowEmpty,
  parseCsvString,
  parseSpreadsheetFile,
  parseXlsxInput,
  type RawCell,
  type RawRow,
} from './spreadsheetParser';
import { loadState, mutateState, resolveDeps, type ServiceDeps } from './storage';
import {
  MAX_NAME_LENGTH,
  MAX_STRENGTH_LENGTH,
  MAX_UNIT_LENGTH,
  isValidTodayParam,
  productCompositeKey,
  validateCostPrice,
  validateDateNotFuture,
  validateExpiryNotPast,
  validatePositiveInteger,
} from './validation';

export interface ImportRowError {
  rowNumber: number; // Spreadsheet row number (header = row 1)
  field: string;
  reason: string;
}

export interface ValidRegisterImportRow {
  rowNumber: number;
  productName: string;
  strength: string | null;
  unit: string;
  quantity: number;
  expiryDate: string;
  supplierId: string;
  supplierName: string;
  costPrice: number | null;
}

export interface RegisterImportPreview {
  totalDataRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  validRows: ValidRegisterImportRow[];
  errors: ImportRowError[];
  duplicateRows: Array<{ rowNumber: number; summary: string }>;
}

export interface RegisterImportCommitResult {
  productsCreated: number;
  batchesCreated: number;
  skippedDuplicates: number;
}

export interface ValidSalesImportRow {
  rowNumber: number;
  productId: string;
  productLabel: string;
  quantity: number;
  date: string;
}

export interface SalesImportPreview {
  totalDataRows: number;
  validCount: number;
  errorCount: number;
  validRows: ValidSalesImportRow[];
  errors: ImportRowError[];
}

export interface SalesImportCommitResult {
  salesCreated: number;
}

export const REGISTER_CSV_TEMPLATE = [
  'name,strength,unit,quantity,expiry,supplier,cost',
  'Napa Extra,,strips,40,03/2027,ACI,',
  'Seclo,20mg,boxes,12,01/2027,Square,',
  'Cough syrup,100ml,bottles,6,12/2026,Beximco,',
].join('\n');

export const SALES_CSV_TEMPLATE = [
  'product,strength,supplier,quantity,date',
  'Napa Extra,,ACI,5,2026-12-01',
].join('\n');

type RegisterColumn =
  | 'name'
  | 'strength'
  | 'unit'
  | 'quantity'
  | 'expiry'
  | 'supplier'
  | 'cost';

const REGISTER_HEADER_ALIASES: Record<string, RegisterColumn> = {
  name: 'name',
  product: 'name',
  'product name': 'name',
  strength: 'strength',
  unit: 'unit',
  quantity: 'quantity',
  qty: 'quantity',
  expiry: 'expiry',
  'expiry date': 'expiry',
  exp: 'expiry',
  supplier: 'supplier',
  'supplier name': 'supplier',
  cost: 'cost',
  'cost price': 'cost',
};

type SalesColumn = 'product' | 'strength' | 'supplier' | 'quantity' | 'date';

const SALES_HEADER_ALIASES: Record<string, SalesColumn> = {
  product: 'product',
  'product name': 'product',
  name: 'product',
  strength: 'strength',
  supplier: 'supplier',
  'supplier name': 'supplier',
  quantity: 'quantity',
  qty: 'quantity',
  date: 'date',
  'sale date': 'date',
};

function mapHeaders<T extends string>(
  headerRow: RawRow,
  aliases: Record<string, T>,
): Partial<Record<T, number>> {
  const mapping: Partial<Record<T, number>> = {};
  headerRow.forEach((cell, idx) => {
    const key = normalizeText(cellToTrimmedString(cell));
    const col = aliases[key];
    if (col !== undefined && mapping[col] === undefined) {
      mapping[col] = idx;
    }
  });
  return mapping;
}

function getCell(row: RawRow, index: number | undefined): RawCell {
  if (index === undefined || index < 0 || index >= row.length) {
    return null;
  }
  return row[index];
}

/**
 * Parses a register quantity cell which may be an integer or a string like "40 strips".
 */
export function parseRegisterQuantityCell(
  cell: RawCell,
): Result<{ quantity: number; extractedUnit: string | null }> {
  if (cell === null || cell === undefined) {
    return {
      ok: false,
      errors: [{ field: 'quantity', message: 'Quantity is required.' }],
    };
  }

  if (typeof cell === 'number') {
    const qtyRes = validatePositiveInteger(cell, 'quantity', 'Quantity');
    if (!qtyRes.ok) return qtyRes;
    return { ok: true, value: { quantity: qtyRes.value, extractedUnit: null } };
  }

  if (cell instanceof Date || typeof cell === 'boolean') {
    return {
      ok: false,
      errors: [{ field: 'quantity', message: 'Quantity must be a whole number.' }],
    };
  }

  const trimmed = cell.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'quantity', message: 'Quantity is required.' }],
    };
  }

  const match = /^(-?\d+(?:\.\d+)?)(?:\s+([a-zA-Z].*))?$/.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      errors: [
        {
          field: 'quantity',
          message: `Quantity "${trimmed}" must be a whole number (e.g. "40" or "40 strips").`,
        },
      ],
    };
  }

  const num = Number(match[1]);
  const qtyRes = validatePositiveInteger(num, 'quantity', 'Quantity');
  if (!qtyRes.ok) return qtyRes;

  const extractedUnit = cleanOptionalText(match[2] ?? null);
  return {
    ok: true,
    value: {
      quantity: qtyRes.value,
      extractedUnit,
    },
  };
}

/**
 * Converts a spreadsheet date cell (string, Excel serial number, or UTC Date) to 'YYYY-MM-DD'.
 */
export function cellToExpiryDateString(
  cell: RawCell,
  today: string,
): Result<string> {
  if (cell === null || cell === undefined) {
    return {
      ok: false,
      errors: [{ field: 'expiry', message: 'Expiry date is required.' }],
    };
  }
  if (typeof cell === 'boolean') {
    return {
      ok: false,
      errors: [{ field: 'expiry', message: 'Expiry date is invalid.' }],
    };
  }
  const input = typeof cell === 'string' ? cell.trim() : cell;
  if (typeof input === 'string' && input.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'expiry', message: 'Expiry date is required.' }],
    };
  }
  return validateExpiryNotPast(input, today);
}

export function previewRegisterImportFromRows(
  rows: RawRow[],
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<RegisterImportPreview> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }
  if (rows.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'file', message: 'Spreadsheet contains no header row.' }],
    };
  }

  const headers = mapHeaders(rows[0], REGISTER_HEADER_ALIASES);
  const missingCols: string[] = [];
  if (headers.name === undefined) missingCols.push('name');
  if (headers.quantity === undefined) missingCols.push('quantity');
  if (headers.expiry === undefined) missingCols.push('expiry');
  if (headers.supplier === undefined) missingCols.push('supplier');

  if (missingCols.length > 0) {
    return {
      ok: false,
      errors: [
        {
          field: 'headers',
          message: `Missing required column(s): ${missingCols.join(', ')}.`,
        },
      ],
    };
  }

  const { storage } = resolveDeps(deps);
  const state = loadState(storage).data;

  const supplierByNormalizedName = new Map(
    state.suppliers.map((s) => [normalizeText(s.name), s]),
  );
  const existingProductByKey = new Map(
    state.products.map((p) => [
      productCompositeKey(p.name, p.strength, p.supplierId),
      p,
    ]),
  );
  const existingBatchKeys = new Set(
    state.batches.map((b) => `${b.productId}|${b.expiryDate}`),
  );
  const seenBatchKeysInFile = new Set<string>();

  const validRows: ValidRegisterImportRow[] = [];
  const errors: ImportRowError[] = [];
  const duplicateRows: Array<{ rowNumber: number; summary: string }> = [];
  let totalDataRows = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (isRowEmpty(row)) {
      continue;
    }

    totalDataRows += 1;
    const rowNumber = i + 1; // Header = row 1

    const rawName = cellToTrimmedString(getCell(row, headers.name));
    const rawStrength = cellToTrimmedString(getCell(row, headers.strength));
    const rawUnit = cellToTrimmedString(getCell(row, headers.unit));
    const rawQtyCell = getCell(row, headers.quantity);
    const rawExpiryCell = getCell(row, headers.expiry);
    const rawSupplier = cellToTrimmedString(getCell(row, headers.supplier));
    const rawCost = cellToTrimmedString(getCell(row, headers.cost));

    let rowHasError = false;

    const cleanedName = cleanText(rawName);
    if (cleanedName.length === 0) {
      errors.push({ rowNumber, field: 'name', reason: 'Product name is required.' });
      rowHasError = true;
    } else if (cleanedName.length > MAX_NAME_LENGTH) {
      errors.push({
        rowNumber,
        field: 'name',
        reason: `Product name must be ${MAX_NAME_LENGTH} characters or fewer.`,
      });
      rowHasError = true;
    }

    const cleanedStrength = cleanOptionalText(rawStrength);
    if (cleanedStrength !== null && cleanedStrength.length > MAX_STRENGTH_LENGTH) {
      errors.push({
        rowNumber,
        field: 'strength',
        reason: `Strength must be ${MAX_STRENGTH_LENGTH} characters or fewer.`,
      });
      rowHasError = true;
    }

    const cleanedSupplier = cleanText(rawSupplier);
    const matchedSupplier =
      cleanedSupplier.length > 0
        ? supplierByNormalizedName.get(normalizeText(cleanedSupplier))
        : undefined;
    if (cleanedSupplier.length === 0) {
      errors.push({ rowNumber, field: 'supplier', reason: 'Supplier is required.' });
      rowHasError = true;
    } else if (!matchedSupplier) {
      errors.push({
        rowNumber,
        field: 'supplier',
        reason: `Unknown supplier '${cleanedSupplier}'.`,
      });
      rowHasError = true;
    }

    const qtyResult = parseRegisterQuantityCell(rawQtyCell);
    if (!qtyResult.ok) {
      for (const err of qtyResult.errors) {
        errors.push({ rowNumber, field: 'quantity', reason: err.message });
      }
      rowHasError = true;
    }

    const colUnit = cleanOptionalText(rawUnit);
    const resolvedUnit =
      colUnit ?? (qtyResult.ok ? qtyResult.value.extractedUnit : null) ?? 'unit';
    if (resolvedUnit.length > MAX_UNIT_LENGTH) {
      errors.push({
        rowNumber,
        field: 'unit',
        reason: `Unit must be ${MAX_UNIT_LENGTH} characters or fewer.`,
      });
      rowHasError = true;
    }

    const expiryResult = cellToExpiryDateString(rawExpiryCell, today);
    if (!expiryResult.ok) {
      for (const err of expiryResult.errors) {
        errors.push({ rowNumber, field: 'expiry', reason: err.message });
      }
      rowHasError = true;
    }

    const costResult = validateCostPrice(rawCost === '' ? null : rawCost);
    if (!costResult.ok) {
      for (const err of costResult.errors) {
        errors.push({ rowNumber, field: 'cost', reason: err.message });
      }
      rowHasError = true;
    }

    if (
      rowHasError ||
      !matchedSupplier ||
      !qtyResult.ok ||
      !expiryResult.ok ||
      !costResult.ok
    ) {
      continue;
    }

    const prodKey = productCompositeKey(
      cleanedName,
      cleanedStrength,
      matchedSupplier.id,
    );
    const existingProduct = existingProductByKey.get(prodKey);
    const batchKey = existingProduct
      ? `existing:${existingProduct.id}|${expiryResult.value}`
      : `new:${prodKey}|${expiryResult.value}`;

    const isDuplicateInDb =
      existingProduct !== undefined &&
      existingBatchKeys.has(`${existingProduct.id}|${expiryResult.value}`);
    const isDuplicateInFile = seenBatchKeysInFile.has(batchKey);

    if (isDuplicateInDb || isDuplicateInFile) {
      duplicateRows.push({
        rowNumber,
        summary: `${cleanedName}${cleanedStrength ? ` ${cleanedStrength}` : ''} (${matchedSupplier.name}) exp ${expiryResult.value}`,
      });
      continue;
    }

    seenBatchKeysInFile.add(batchKey);
    validRows.push({
      rowNumber,
      productName: cleanedName,
      strength: cleanedStrength,
      unit: resolvedUnit,
      quantity: qtyResult.value.quantity,
      expiryDate: expiryResult.value,
      supplierId: matchedSupplier.id,
      supplierName: matchedSupplier.name,
      costPrice: costResult.value,
    });
  }

  return {
    ok: true,
    value: {
      totalDataRows,
      validCount: validRows.length,
      errorCount: errors.length,
      duplicateCount: duplicateRows.length,
      validRows,
      errors,
      duplicateRows,
    },
  };
}

export function previewRegisterImportCsv(
  csvText: string,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<RegisterImportPreview> {
  const parsed = parseCsvString(csvText);
  if (!parsed.ok) return parsed;
  return previewRegisterImportFromRows(parsed.value, today, deps);
}

export async function previewRegisterImportXlsx(
  input: Blob | ArrayBuffer | ArrayBufferView,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Promise<Result<RegisterImportPreview>> {
  const parsed = await parseXlsxInput(input);
  if (!parsed.ok) return parsed;
  return previewRegisterImportFromRows(parsed.value, today, deps);
}

export async function previewRegisterImportFile(
  file: File,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Promise<Result<RegisterImportPreview>> {
  const parsed = await parseSpreadsheetFile(file);
  if (!parsed.ok) return parsed;
  return previewRegisterImportFromRows(parsed.value, today, deps);
}

export function commitRegisterImport(
  preview: RegisterImportPreview,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<RegisterImportCommitResult> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }

  return mutateState(deps, (current, generateId) => {
    const productByKey = new Map(
      current.products.map((p) => [
        productCompositeKey(p.name, p.strength, p.supplierId),
        p,
      ]),
    );
    const batchKeys = new Set(
      current.batches.map((b) => `${b.productId}|${b.expiryDate}`),
    );
    const supplierIds = new Set(current.suppliers.map((s) => s.id));

    const newProducts: Product[] = [];
    const newBatches: StoredBatch[] = [];
    let skippedDuplicates = 0;

    for (const row of preview.validRows) {
      if (!supplierIds.has(row.supplierId)) {
        return {
          ok: false,
          errors: [
            {
              field: 'supplier',
              message: `Supplier "${row.supplierName}" no longer exists. Please re-run preview.`,
            },
          ],
        };
      }

      const key = productCompositeKey(
        row.productName,
        row.strength,
        row.supplierId,
      );
      let product = productByKey.get(key);
      if (!product) {
        product = {
          id: generateId(),
          name: row.productName,
          strength: row.strength,
          unit: row.unit,
          supplierId: row.supplierId,
          discountAllowed: false,
          maxDiscountPercent: null,
          costPrice: row.costPrice,
          createdAt: today,
        };
        productByKey.set(key, product);
        newProducts.push(product);
      }

      const batchKey = `${product.id}|${row.expiryDate}`;
      if (batchKeys.has(batchKey)) {
        skippedDuplicates += 1;
        continue;
      }

      batchKeys.add(batchKey);
      newBatches.push({
        id: generateId(),
        productId: product.id,
        quantity: row.quantity,
        expiryDate: row.expiryDate,
        createdAt: today,
      });
    }

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          products: [...current.products, ...newProducts],
          batches: [...current.batches, ...newBatches],
        },
        output: {
          productsCreated: newProducts.length,
          batchesCreated: newBatches.length,
          skippedDuplicates,
        },
      },
    };
  });
}

function cellToSaleDateString(cell: RawCell, today: string): Result<string> {
  if (cell === null || cell === undefined) {
    return {
      ok: false,
      errors: [{ field: 'date', message: 'Sale date is required.' }],
    };
  }
  if (typeof cell === 'boolean') {
    return {
      ok: false,
      errors: [{ field: 'date', message: 'Sale date is invalid.' }],
    };
  }
  const input = typeof cell === 'string' ? cell.trim() : cell;
  if (typeof input === 'string' && input.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'date', message: 'Sale date is required.' }],
    };
  }
  return validateDateNotFuture(input, today, 'date');
}

export function previewSalesImportFromRows(
  rows: RawRow[],
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<SalesImportPreview> {
  if (!isValidTodayParam(today)) {
    return {
      ok: false,
      errors: [{ field: 'today', message: `Invalid reference date "${today}".` }],
    };
  }
  if (rows.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'file', message: 'Spreadsheet contains no header row.' }],
    };
  }

  const headers = mapHeaders(rows[0], SALES_HEADER_ALIASES);
  const missingCols: string[] = [];
  if (headers.product === undefined) missingCols.push('product');
  if (headers.quantity === undefined) missingCols.push('quantity');
  if (headers.date === undefined) missingCols.push('date');

  if (missingCols.length > 0) {
    return {
      ok: false,
      errors: [
        {
          field: 'headers',
          message: `Missing required column(s): ${missingCols.join(', ')}.`,
        },
      ],
    };
  }

  const { storage } = resolveDeps(deps);
  const state = loadState(storage).data;

  const supplierNameById = new Map(
    state.suppliers.map((s) => [s.id, normalizeText(s.name)]),
  );
  const supplierDisplayById = new Map(state.suppliers.map((s) => [s.id, s.name]));

  const validRows: ValidSalesImportRow[] = [];
  const errors: ImportRowError[] = [];
  let totalDataRows = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (isRowEmpty(row)) {
      continue;
    }

    totalDataRows += 1;
    const rowNumber = i + 1;

    const rawProduct = cellToTrimmedString(getCell(row, headers.product));
    const rawStrength = cellToTrimmedString(getCell(row, headers.strength));
    const rawSupplier = cellToTrimmedString(getCell(row, headers.supplier));
    const rawQtyCell = getCell(row, headers.quantity);
    const rawDateCell = getCell(row, headers.date);

    let rowHasError = false;

    const cleanedProduct = cleanText(rawProduct);
    if (cleanedProduct.length === 0) {
      errors.push({
        rowNumber,
        field: 'product',
        reason: 'Product name is required.',
      });
      rowHasError = true;
    }

    const qtyRes = validatePositiveInteger(
      typeof rawQtyCell === 'string' ? rawQtyCell.trim() : rawQtyCell,
      'quantity',
      'Quantity',
    );
    if (!qtyRes.ok) {
      for (const err of qtyRes.errors) {
        errors.push({ rowNumber, field: 'quantity', reason: err.message });
      }
      rowHasError = true;
    }

    const dateRes = cellToSaleDateString(rawDateCell, today);
    if (!dateRes.ok) {
      for (const err of dateRes.errors) {
        errors.push({ rowNumber, field: 'date', reason: err.message });
      }
      rowHasError = true;
    }

    let matchedProduct: Product | undefined;
    if (cleanedProduct.length > 0) {
      const targetName = normalizeText(cleanedProduct);
      const targetStrength = cleanOptionalText(rawStrength);
      const targetSupplier = cleanOptionalText(rawSupplier);

      const matches = state.products.filter((p) => {
        if (normalizeText(p.name) !== targetName) return false;
        if (
          targetStrength !== null &&
          normalizeOptionalText(p.strength) !== normalizeOptionalText(targetStrength)
        ) {
          return false;
        }
        if (targetSupplier !== null) {
          const supNorm = supplierNameById.get(p.supplierId);
          if (supNorm !== normalizeText(targetSupplier)) {
            return false;
          }
        }
        return true;
      });

      if (matches.length === 0) {
        errors.push({
          rowNumber,
          field: 'product',
          reason: `No matching product found for "${cleanedProduct}".`,
        });
        rowHasError = true;
      } else if (matches.length > 1) {
        errors.push({
          rowNumber,
          field: 'product',
          reason: `Product "${cleanedProduct}" is ambiguous, add strength or supplier.`,
        });
        rowHasError = true;
      } else {
        matchedProduct = matches[0];
      }
    }

    if (rowHasError || !matchedProduct || !qtyRes.ok || !dateRes.ok) {
      continue;
    }

    const supDisplay = supplierDisplayById.get(matchedProduct.supplierId) ?? '';
    const label = `${matchedProduct.name}${matchedProduct.strength ? ` ${matchedProduct.strength}` : ''}${supDisplay ? ` (${supDisplay})` : ''}`;

    validRows.push({
      rowNumber,
      productId: matchedProduct.id,
      productLabel: label,
      quantity: qtyRes.value,
      date: dateRes.value,
    });
  }

  return {
    ok: true,
    value: {
      totalDataRows,
      validCount: validRows.length,
      errorCount: errors.length,
      validRows,
      errors,
    },
  };
}

export function previewSalesImportCsv(
  csvText: string,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Result<SalesImportPreview> {
  const parsed = parseCsvString(csvText);
  if (!parsed.ok) return parsed;
  return previewSalesImportFromRows(parsed.value, today, deps);
}

export async function previewSalesImportXlsx(
  input: Blob | ArrayBuffer | ArrayBufferView,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Promise<Result<SalesImportPreview>> {
  const parsed = await parseXlsxInput(input);
  if (!parsed.ok) return parsed;
  return previewSalesImportFromRows(parsed.value, today, deps);
}

export async function previewSalesImportFile(
  file: File,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): Promise<Result<SalesImportPreview>> {
  const parsed = await parseSpreadsheetFile(file);
  if (!parsed.ok) return parsed;
  return previewSalesImportFromRows(parsed.value, today, deps);
}

export function commitSalesImport(
  preview: SalesImportPreview,
  deps?: Partial<ServiceDeps>,
): Result<SalesImportCommitResult> {
  return mutateState(deps, (current, generateId) => {
    const productIds = new Set(current.products.map((p) => p.id));
    const newSales: SaleRecord[] = [];

    for (const row of preview.validRows) {
      if (!productIds.has(row.productId)) {
        return {
          ok: false,
          errors: [
            {
              field: 'product',
              message: `Product "${row.productLabel}" no longer exists. Please re-run preview.`,
            },
          ],
        };
      }
      newSales.push({
        id: generateId(),
        productId: row.productId,
        quantity: row.quantity,
        date: row.date,
      });
    }

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          sales: [...current.sales, ...newSales],
        },
        output: {
          salesCreated: newSales.length,
        },
      },
    };
  });
}

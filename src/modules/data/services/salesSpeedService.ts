import type {
  Product,
  Result,
  SaleRecord,
  SalesWindowDays,
  Settings,
} from '../../../shared/types/types';
import { addDays, compareDates, daysBetween, todayString } from '../utils/dates';
import { loadState, mutateState, resolveDeps, type ServiceDeps } from './storage';
import { isValidTodayParam, validateSalesWindowDays } from './validation';

export function getSettings(deps?: Partial<ServiceDeps>): Settings {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.settings;
}

export function updateSettings(
  input: { salesWindowDays: SalesWindowDays },
  deps?: Partial<ServiceDeps>,
): Result<Settings> {
  return mutateState(deps, (current) => {
    const validated = validateSalesWindowDays(input.salesWindowDays);
    if (!validated.ok) {
      return validated;
    }

    const updated: Settings = {
      ...current.settings,
      salesWindowDays: validated.value,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          settings: updated,
        },
        output: updated,
      },
    };
  });
}

/**
 * Pure calculation of product sales speed (units/day) rounded to 4 decimal places.
 * - Returns null if there is no SaleRecord on or before `today` for the product.
 * - Otherwise effectiveDays = min(windowDays, daysBetween(firstSaleDate, today) + 1).
 * - Sums sales inside [today - (windowDays - 1), today] inclusive.
 * - Returns 0 (not null) if the product has history prior to the window but zero sales inside it.
 */
export function calculateSalesSpeed(
  sales: readonly SaleRecord[],
  productId: string,
  windowDays: SalesWindowDays,
  today: string,
): number | null {
  if (!isValidTodayParam(today)) {
    throw new Error(`Invalid reference date "${today}".`);
  }

  const productSales = sales.filter(
    (s) => s.productId === productId && compareDates(s.date, today) <= 0,
  );

  if (productSales.length === 0) {
    return null;
  }

  let firstSaleDate = productSales[0].date;
  for (let i = 1; i < productSales.length; i += 1) {
    if (compareDates(productSales[i].date, firstSaleDate) < 0) {
      firstSaleDate = productSales[i].date;
    }
  }

  const daysSinceFirst = daysBetween(firstSaleDate, today) + 1;
  const effectiveDays = Math.min(windowDays, daysSinceFirst);
  const windowStart = addDays(today, -(windowDays - 1));

  let sumInWindow = 0;
  for (const sale of productSales) {
    if (compareDates(sale.date, windowStart) >= 0) {
      sumInWindow += sale.quantity;
    }
  }

  return Math.round((sumInWindow / effectiveDays) * 10000) / 10000;
}

export function getSalesSpeed(
  productId: string,
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): number | null {
  const { storage } = resolveDeps(deps);
  const data = loadState(storage).data;
  return calculateSalesSpeed(
    data.sales,
    productId,
    data.settings.salesWindowDays,
    today,
  );
}

export interface ProductSalesSpeedRow {
  product: Product;
  salesSpeed: number | null;
  windowDays: SalesWindowDays;
}

export function getAllSalesSpeeds(
  today: string = todayString(),
  deps?: Partial<ServiceDeps>,
): ProductSalesSpeedRow[] {
  const { storage } = resolveDeps(deps);
  const data = loadState(storage).data;
  const windowDays = data.settings.salesWindowDays;

  return data.products.map((product) => ({
    product,
    salesSpeed: calculateSalesSpeed(data.sales, product.id, windowDays, today),
    windowDays,
  }));
}

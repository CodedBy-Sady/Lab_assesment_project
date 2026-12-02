import type { Batch } from '../../../shared/types/types';
import { addDays, daysBetween } from '../../data/utils/dates';

export type ConfidenceLevel = 'normal' | 'low';

export interface SellOutMetrics {
  daysToSellOut: number | null;
  willSellOut: boolean;
  confidence: ConfidenceLevel;
}

export interface ReturnWindow {
  returnDeadline: string | null;
  returnDinBaki: number | null;
}

/**
 * FR10: Signed days until expiry (expiryDate - today).
 * Negative means already expired (matches Member 1's isExpired: expiryDate < today).
 */
export function computeDinBaki(expiryDate: string, today: string): number {
  return daysBetween(today, expiryDate);
}

/**
 * FR11: Return deadline and days remaining until return cutoff.
 * Respects Member 1's `returnAccepted` flag and `returnCutoffDays`.
 */
export function computeReturnWindow(
  batch: Pick<Batch, 'expiryDate' | 'returnAccepted' | 'returnCutoffDays'>,
  today: string,
): ReturnWindow {
  if (!batch.returnAccepted || batch.returnCutoffDays === null) {
    return { returnDeadline: null, returnDinBaki: null };
  }
  const returnDeadline = addDays(batch.expiryDate, -batch.returnCutoffDays);
  const returnDinBaki = daysBetween(today, returnDeadline);
  return { returnDeadline, returnDinBaki };
}

/**
 * FR12 & FR19: Predict sell-out before expiry.
 * Per Member 1's contract:
 * - `salesSpeed === null` means no sales history exists -> conservative rule (willSellOut = false, confidence = 'low').
 * - `salesSpeed === 0` means history exists with 0 units sold in the window -> daysToSellOut = Infinity, willSellOut = false.
 */
export function computeSellOut(
  qty: number,
  dinBaki: number,
  salesSpeed: number | null,
  sellOutBuffer: number,
): SellOutMetrics {
  if (salesSpeed === null) {
    return {
      daysToSellOut: null,
      willSellOut: false,
      confidence: 'low',
    };
  }

  const daysToSellOut = salesSpeed === 0 ? Infinity : qty / salesSpeed;
  const projectedSold = salesSpeed * Math.max(dinBaki, 0);
  const willSellOut = projectedSold >= qty * sellOutBuffer;

  return {
    daysToSellOut,
    willSellOut,
    confidence: 'normal',
  };
}

/**
 * FR17: Compute value at risk = quantity * costPrice, or null if costPrice is missing.
 */
export function computeValueAtRisk(
  quantity: number,
  costPrice: number | null,
): number | null {
  if (costPrice === null) {
    return null;
  }
  return Math.round(quantity * costPrice * 100) / 100;
}

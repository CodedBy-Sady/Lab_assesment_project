import type { Batch } from '../../../shared/types/types';

export type BatchOptionType = 'Return' | 'Discount' | 'Nothing';

export interface BatchOption {
  type: BatchOptionType;
  available: boolean;
  deadline: string | null;
  note: string;
}

/**
 * FR16: Build Return, Discount, or Nothing options for a batch.
 * Uses Member 1's `returnAccepted`, `discountAllowed`, and `maxDiscountPercent`.
 */
export function buildBatchOptions(
  batch: Pick<
    Batch,
    'expiryDate' | 'returnAccepted' | 'discountAllowed' | 'maxDiscountPercent'
  >,
  dinBaki: number,
  returnDeadline: string | null,
  returnDinBaki: number | null,
): BatchOption[] {
  const options: BatchOption[] = [];

  const returnAvailable =
    batch.returnAccepted && returnDinBaki !== null && returnDinBaki >= 0;
  if (returnAvailable) {
    options.push({
      type: 'Return',
      available: true,
      deadline: returnDeadline,
      note: `Return to supplier within ${returnDinBaki} day(s).`,
    });
  }

  const discountAvailable = batch.discountAllowed && dinBaki > 0;
  if (discountAvailable) {
    const capText =
      batch.maxDiscountPercent !== null
        ? ` (up to ${batch.maxDiscountPercent}%)`
        : '';
    options.push({
      type: 'Discount',
      available: true,
      deadline: batch.expiryDate,
      note: `Discount stock${capText} before expiry in ${dinBaki} day(s).`,
    });
  }

  if (options.length === 0) {
    options.push({
      type: 'Nothing',
      available: true,
      deadline: null,
      note: 'No return or discount option available.',
    });
  }

  return options;
}

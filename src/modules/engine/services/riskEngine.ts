import type { Batch, State } from '../../../shared/types/types';
import { getBatchRecords } from '../../data';
import { compareDates, isValidDateString, todayString } from '../../data/utils/dates';
import { buildBatchOptions, type BatchOption } from './options';
import {
  computeDinBaki,
  computeReturnWindow,
  computeSellOut,
  computeValueAtRisk,
  type ConfidenceLevel,
} from './returnDeadline';

export interface EngineConfig {
  actTodayDays: number;
  earlyWatchDays: number;
  discountUrgentDays: number;
  sellOutBuffer: number;
  wUrgency: number;
  wValue: number;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  actTodayDays: 14,
  earlyWatchDays: 180,
  discountUrgentDays: 7,
  sellOutBuffer: 1.0,
  wUrgency: 0.6,
  wValue: 0.4,
};

export interface BatchDecision {
  batchId: string;
  productId: string;
  productName: string;
  strength: string | null;
  unit: string;
  supplierId: string;
  supplier: string;
  quantity: number;
  expiryDate: string;
  dinBaki: number;
  returnDeadline: string | null;
  returnDinBaki: number | null;
  salesSpeed: number | null;
  daysToSellOut: number | null;
  willSellOut: boolean;
  state: State;
  flagged: boolean;
  needsDecisionToday: boolean;
  reasonCode: string;
  reasonText: string;
  options: BatchOption[];
  valueAtRisk: number | null;
  priorityScore: number | null;
  rank: number | null;
  confidence: ConfidenceLevel;
}

export interface RiskEngineOutput {
  decisions: BatchDecision[];
  lost: BatchDecision[];
  safeCount: number;
  generatedFor: string;
  warnings: string[];
}

/**
 * FR20: Resolve and validate EngineConfig, failing fast on invalid values.
 */
export function resolveEngineConfig(
  overrides?: Partial<EngineConfig>,
): EngineConfig {
  const config: EngineConfig = { ...DEFAULT_ENGINE_CONFIG, ...overrides };

  if (config.actTodayDays < 0) {
    throw new Error(`actTodayDays must be >= 0, got ${config.actTodayDays}`);
  }
  if (config.earlyWatchDays <= 0) {
    throw new Error(`earlyWatchDays must be > 0, got ${config.earlyWatchDays}`);
  }
  if (config.earlyWatchDays < config.actTodayDays) {
    throw new Error(
      `earlyWatchDays (${config.earlyWatchDays}) must be >= actTodayDays (${config.actTodayDays})`,
    );
  }
  if (config.discountUrgentDays < 0) {
    throw new Error(
      `discountUrgentDays must be >= 0, got ${config.discountUrgentDays}`,
    );
  }
  if (config.sellOutBuffer <= 0) {
    throw new Error(`sellOutBuffer must be > 0, got ${config.sellOutBuffer}`);
  }
  if (config.wUrgency < 0 || config.wValue < 0) {
    throw new Error(
      `Weights must be non-negative, got wUrgency=${config.wUrgency}, wValue=${config.wValue}`,
    );
  }
  if (Math.abs(config.wUrgency + config.wValue - 1.0) > 1e-6) {
    throw new Error(
      `wUrgency + wValue must equal 1.0, got ${config.wUrgency + config.wValue}`,
    );
  }

  return config;
}

interface Classification {
  state: State;
  flagged: boolean;
  needsDecisionToday: boolean;
  reasonCode: string;
  reasonText: string;
}

/**
 * FR13-FR15 & FR19: Deterministic state classification.
 */
function classifyBatch(
  dinBaki: number,
  returnAccepted: boolean,
  returnDinBaki: number | null,
  willSellOut: boolean,
  discountAllowed: boolean,
  confidence: ConfidenceLevel,
  config: EngineConfig,
): Classification {
  // Member 1 contract: expiryDate < today (dinBaki < 0) is expired; expiryDate === today is NOT expired.
  if (dinBaki < 0) {
    return {
      state: 'Lost',
      flagged: false,
      needsDecisionToday: false,
      reasonCode: 'EXPIRED',
      reasonText: 'Batch has already expired with stock remaining.',
    };
  }

  // FR14: Fast-mover suppression (only when history exists, i.e., salesSpeed !== null)
  if (willSellOut) {
    return {
      state: 'Safe',
      flagged: false,
      needsDecisionToday: false,
      reasonCode: 'FAST_MOVER',
      reasonText: 'Current sales speed will clear this batch before expiry.',
    };
  }

  const lowHistory = confidence === 'low';

  // Return still possible
  if (returnAccepted && returnDinBaki !== null && returnDinBaki >= 0) {
    if (returnDinBaki <= config.actTodayDays) {
      return {
        state: 'ActToday',
        flagged: true,
        needsDecisionToday: true,
        reasonCode: lowHistory ? 'NO_HISTORY' : 'RETURN_CLOSING',
        reasonText: lowHistory
          ? 'No sales history; supplier return window closes soon.'
          : `Supplier return window closes in ${returnDinBaki} day(s).`,
      };
    }
    if (dinBaki <= config.earlyWatchDays) {
      return {
        state: 'Watch',
        flagged: true,
        needsDecisionToday: false,
        reasonCode: lowHistory ? 'NO_HISTORY' : 'SLOW_MOVER',
        reasonText: lowHistory
          ? 'No sales history to confirm sell-out before expiry.'
          : 'Ei speed-e bikri hole expiry-r age sesh hobe na.',
      };
    }
    return {
      state: 'Safe',
      flagged: false,
      needsDecisionToday: false,
      reasonCode: 'NOT_AT_RISK_YET',
      reasonText: 'Expiry and return deadline are still far away.',
    };
  }

  // Return window passed or not accepted
  if (discountAllowed && dinBaki > 0) {
    const urgent = dinBaki <= config.discountUrgentDays;
    return {
      state: 'DiscountOnly',
      flagged: true,
      needsDecisionToday: urgent,
      reasonCode: lowHistory ? 'NO_HISTORY' : 'RETURN_PASSED_DISCOUNT_OK',
      reasonText: lowHistory
        ? 'No sales history; return unavailable, discount is the only option.'
        : 'Return window unavailable; discount before expiry.',
    };
  }

  return {
    state: 'Lost',
    flagged: false,
    needsDecisionToday: false,
    reasonCode: 'NO_ACTION_POSSIBLE',
    reasonText: 'Return window unavailable and discounting is not allowed.',
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function effectiveDeadlineDays(item: BatchDecision): number {
  if (item.returnDinBaki !== null && item.returnDinBaki >= 0) {
    return item.returnDinBaki;
  }
  return item.dinBaki;
}

function effectiveDeadlineDate(item: BatchDecision): string {
  if (
    item.returnDinBaki !== null &&
    item.returnDinBaki >= 0 &&
    item.returnDeadline !== null
  ) {
    return item.returnDeadline;
  }
  return item.expiryDate;
}

/**
 * FR18: Score, sort, and rank flagged batches.
 */
function rankFlaggedBatches(
  flaggedItems: BatchDecision[],
  config: EngineConfig,
): BatchDecision[] {
  if (flaggedItems.length === 0) {
    return [];
  }

  const positiveValues = flaggedItems
    .map((item) => item.valueAtRisk)
    .filter((v): v is number => v !== null && v > 0);
  const maxValue = positiveValues.length > 0 ? Math.max(...positiveValues) : 0;
  const minPositive =
    positiveValues.length > 0 ? Math.min(...positiveValues) : 0;
  const useLog = minPositive > 0 && maxValue / minPositive > 100;

  const scored = flaggedItems.map((item) => {
    const daysToDeadline = effectiveDeadlineDays(item);
    const ratio = clamp(daysToDeadline / config.earlyWatchDays, 0, 1);
    const urgencyScore = 100 * (1 - ratio);

    let valueScore = 0;
    if (item.valueAtRisk !== null && item.valueAtRisk > 0 && maxValue > 0) {
      valueScore = useLog
        ? 100 * (Math.log1p(item.valueAtRisk) / Math.log1p(maxValue))
        : 100 * (item.valueAtRisk / maxValue);
    }

    const priorityScore =
      Math.round(
        (config.wUrgency * urgencyScore + config.wValue * valueScore) * 100,
      ) / 100;

    return { ...item, priorityScore };
  });

  scored.sort((a, b) => {
    if (a.needsDecisionToday !== b.needsDecisionToday) {
      return a.needsDecisionToday ? -1 : 1;
    }
    const scoreDiff = (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    const deadlineCmp = compareDates(
      effectiveDeadlineDate(a),
      effectiveDeadlineDate(b),
    );
    if (deadlineCmp !== 0) {
      return deadlineCmp;
    }
    const valDiff = (b.valueAtRisk ?? -1) - (a.valueAtRisk ?? -1);
    if (valDiff !== 0) {
      return valDiff;
    }
    return a.batchId.localeCompare(b.batchId);
  });

  return scored.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

/**
 * Run the Decision Engine on a list of Member 1 `Batch` records.
 */
export function runRiskEngine(
  batches: readonly Batch[],
  today: string = todayString(),
  configOverrides?: Partial<EngineConfig>,
  excludeBatchIds?: Iterable<string>,
): RiskEngineOutput {
  if (!isValidDateString(today)) {
    throw new Error(`Invalid today date "${today}". Expected YYYY-MM-DD.`);
  }

  const config = resolveEngineConfig(configOverrides);
  const excluded = new Set(excludeBatchIds ?? []);
  const flaggedItems: BatchDecision[] = [];
  const lostItems: BatchDecision[] = [];
  const warnings: string[] = [];
  let safeCount = 0;

  for (const batch of batches) {
    if (excluded.has(batch.batchId)) {
      continue;
    }

    if (!Number.isFinite(batch.quantity) || batch.quantity <= 0) {
      if (batch.quantity < 0) {
        warnings.push(
          `Batch ${batch.batchId}: negative quantity (${batch.quantity}); skipped.`,
        );
      }
      continue;
    }

    if (!isValidDateString(batch.expiryDate)) {
      warnings.push(
        `Batch ${batch.batchId}: invalid expiryDate "${batch.expiryDate}"; skipped.`,
      );
      continue;
    }

    let salesSpeed = batch.salesSpeed;
    if (salesSpeed !== null && (!Number.isFinite(salesSpeed) || salesSpeed < 0)) {
      warnings.push(
        `Batch ${batch.batchId}: invalid salesSpeed (${salesSpeed}); treated as 0.`,
      );
      salesSpeed = 0;
    }

    let costPrice = batch.costPrice;
    if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
      warnings.push(
        `Batch ${batch.batchId}: invalid costPrice (${costPrice}); treated as missing.`,
      );
      costPrice = null;
    }

    const dinBaki = computeDinBaki(batch.expiryDate, today);
    const { returnDeadline, returnDinBaki } = computeReturnWindow(batch, today);
    const { daysToSellOut, willSellOut, confidence } = computeSellOut(
      batch.quantity,
      dinBaki,
      salesSpeed,
      config.sellOutBuffer,
    );
    const valueAtRisk = computeValueAtRisk(batch.quantity, costPrice);
    const classification = classifyBatch(
      dinBaki,
      batch.returnAccepted,
      returnDinBaki,
      willSellOut,
      batch.discountAllowed,
      confidence,
      config,
    );
    const options = buildBatchOptions(
      batch,
      dinBaki,
      returnDeadline,
      returnDinBaki,
    );

    const record: BatchDecision = {
      batchId: batch.batchId,
      productId: batch.productId,
      productName: batch.productName,
      strength: batch.strength,
      unit: batch.unit,
      supplierId: batch.supplierId,
      supplier: batch.supplier,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      dinBaki,
      returnDeadline,
      returnDinBaki,
      salesSpeed,
      daysToSellOut,
      willSellOut,
      state: classification.state,
      flagged: classification.flagged,
      needsDecisionToday: classification.needsDecisionToday,
      reasonCode: classification.reasonCode,
      reasonText: classification.reasonText,
      options,
      valueAtRisk,
      priorityScore: null,
      rank: null,
      confidence,
    };

    if (classification.state === 'Safe') {
      safeCount += 1;
    } else if (classification.state === 'Lost') {
      lostItems.push(record);
    } else {
      flaggedItems.push(record);
    }
  }

  return {
    decisions: rankFlaggedBatches(flaggedItems, config),
    lost: lostItems,
    safeCount,
    generatedFor: today,
    warnings,
  };
}

/**
 * Convenience entry point for Member 3: reads batches directly from Member 1's `getBatchRecords(today)`.
 */
export function evaluateInventory(
  today: string = todayString(),
  configOverrides?: Partial<EngineConfig>,
  excludeBatchIds?: Iterable<string>,
): RiskEngineOutput {
  const batches = getBatchRecords(today);
  return runRiskEngine(batches, today, configOverrides, excludeBatchIds);
}

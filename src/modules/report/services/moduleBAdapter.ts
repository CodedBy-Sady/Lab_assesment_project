import type { Alert, Batch } from '../../../shared/types/types';
import type { BatchDecision } from '../../engine';
import type {
  DecisionActionType,
  DecisionItem,
  ReturnDeadlineStatus,
  UrgencyLevel,
  WatchItem,
} from '../types/reportTypes';

/**
 * Clean frontend adapter for Module B (`src/modules/engine`) outputs.
 *
 * Module C never calculates risk status, sales velocity, return cutoff dates,
 * or priority rankings. This adapter maps Module B's `BatchDecision` (and
 * backend DTOs or shared `Alert` objects) into UI-ready Module C records.
 */
const VALID_ACTIONS = new Set<DecisionActionType>([
  'RETURNED',
  'DISCOUNTED',
  'DISMISS',
  'SNOOZE',
]);

function normalizeActions(actions: string[]): DecisionActionType[] {
  return actions
    .map((a) => a.trim().toUpperCase() as DecisionActionType)
    .filter((a) => VALID_ACTIONS.has(a));
}

function mapStateToUrgency(state: Alert['state']): UrgencyLevel {
  if (state === 'ActToday') return 'High';
  if (state === 'DiscountOnly') return 'Medium';
  return 'Low';
}

export function formatSalesSpeedLabel(
  salesSpeed: number | null,
  unit: string,
): string {
  if (salesSpeed === null) return 'No sales history';
  if (salesSpeed === 0) return 'Stagnant (0/day)';
  return `${salesSpeed} ${unit}/day`;
}

function resolveEngineUrgency(decision: BatchDecision): UrgencyLevel {
  if (decision.state === 'ActToday') {
    if (
      (decision.returnDinBaki !== null && decision.returnDinBaki <= 3) ||
      decision.dinBaki <= 3
    ) {
      return 'Critical';
    }
    return 'High';
  }
  if (decision.state === 'DiscountOnly') {
    if (decision.dinBaki <= 3) return 'Critical';
    return decision.needsDecisionToday ? 'High' : 'Medium';
  }
  return decision.dinBaki <= 60 ? 'Medium' : 'Low';
}

function resolveReturnDeadlineStatus(
  decision: BatchDecision,
  batch: Batch | undefined,
): ReturnDeadlineStatus {
  if (batch && !batch.returnAccepted) {
    return 'NOT_ACCEPTED';
  }
  if (decision.returnDinBaki === null || decision.returnDinBaki < 0) {
    return 'PASSED';
  }
  if (decision.returnDinBaki <= 3) {
    return 'APPROACHING';
  }
  return 'OPEN';
}

export const moduleBAdapter = {
  adaptDecision(raw: DecisionItem): DecisionItem {
    return {
      ...raw,
      availableActions: normalizeActions(raw.availableActions ?? []),
    };
  },

  adaptEngineDecision(
    decision: BatchDecision,
    batch: Batch | undefined,
    cycleId: string,
  ): Omit<
    DecisionItem,
    | 'status'
    | 'snoozeUntil'
    | 'lastSnoozedUntil'
    | 'wasSnoozed'
    | 'actedAt'
    | 'actedQuantity'
    | 'financialImpact'
    | 'note'
  > {
    const hasReturn = decision.options.some(
      (opt) => opt.type === 'Return' && opt.available,
    );
    const hasDiscount = decision.options.some(
      (opt) => opt.type === 'Discount' && opt.available,
    );

    const availableActions: DecisionActionType[] = [];
    if (hasReturn) availableActions.push('RETURNED');
    if (hasDiscount) availableActions.push('DISCOUNTED');
    availableActions.push('DISMISS', 'SNOOZE');

    const maxDiscountPercent = batch?.maxDiscountPercent ?? null;
    const discountRecoveryRate =
      maxDiscountPercent !== null
        ? Math.max(0, Math.min(1, 1 - maxDiscountPercent / 100))
        : 0.7;

    let discountRestrictionReason: string | null = null;
    if (!hasDiscount) {
      if (batch && !batch.discountAllowed) {
        discountRestrictionReason =
          'Discounting is disabled for this product in Module A rules.';
      } else if (decision.dinBaki <= 0) {
        discountRestrictionReason =
          'Product has expired; discounting is unavailable.';
      } else {
        discountRestrictionReason = 'Discount option is not permitted.';
      }
    }

    return {
      decisionId: `DEC-${decision.batchId}`,
      decisionCycleId: cycleId,
      productId: decision.productId,
      sku: null,
      batchId: decision.batchId,
      productName: decision.productName,
      strength: decision.strength,
      quantity: decision.quantity,
      unit: decision.unit,
      expiryDate: decision.expiryDate,
      supplier: decision.supplier,
      riskStatus: decision.state,
      riskReason: decision.reasonText,
      salesStatus: formatSalesSpeedLabel(decision.salesSpeed, decision.unit),
      returnAccepted: batch?.returnAccepted ?? decision.returnDeadline !== null,
      returnDeadline: decision.returnDeadline,
      returnDeadlineStatus: resolveReturnDeadlineStatus(decision, batch),
      returnDinBaki: decision.returnDinBaki,
      dinBaki: decision.dinBaki,
      urgency: resolveEngineUrgency(decision),
      confidence: decision.confidence,
      priorityScore: decision.priorityScore ?? 0,
      priorityRank: decision.rank ?? 999,
      availableActions,
      unitValue: batch?.costPrice ?? null,
      potentialValue: decision.valueAtRisk,
      returnRecoveryRate: 1.0,
      discountRecoveryRate,
      maxDiscountPercent,
      discountAllowed: hasDiscount,
      discountRestrictionReason,
      category: 'DECISION_REQUIRED',
    };
  },

  adaptEngineWatch(decision: BatchDecision): WatchItem {
    const watchCategory =
      decision.dinBaki <= 60 && decision.reasonCode !== 'SLOW_MOVER'
        ? 'Expiring Soon'
        : 'Slow Moving';

    return {
      watchId: `WCH-${decision.batchId}`,
      productId: decision.productId,
      sku: null,
      batchId: decision.batchId,
      productName: decision.productName,
      strength: decision.strength,
      quantity: decision.quantity,
      unit: decision.unit,
      expiryDate: decision.expiryDate,
      supplier: decision.supplier,
      riskStatus: decision.state,
      watchCategory,
      riskReason: decision.reasonText,
      salesStatus: formatSalesSpeedLabel(decision.salesSpeed, decision.unit),
      estimatedStockValue: decision.valueAtRisk,
      expectedNextAction: decision.options[0]?.note ?? null,
      expectedDeadline: decision.returnDeadline ?? decision.expiryDate,
      category: 'WATCH',
    };
  },

  adaptSharedAlert(alert: Alert, cycleId: string): DecisionItem {
    const actions = normalizeActions(alert.options ?? []);
    return {
      decisionId: `DEC-${alert.batchId}`,
      decisionCycleId: cycleId,
      productId: alert.batchId,
      sku: null,
      batchId: alert.batchId,
      productName: alert.productName,
      strength: null,
      quantity: alert.quantity,
      unit: 'units',
      expiryDate: alert.expiryDate,
      supplier: 'Not specified',
      riskStatus: alert.state,
      riskReason: alert.reason,
      salesStatus: 'Provided by Module B',
      returnAccepted: actions.includes('RETURNED'),
      returnDeadline: alert.deadline || null,
      returnDeadlineStatus: 'OPEN',
      returnDinBaki: null,
      dinBaki: null,
      urgency: mapStateToUrgency(alert.state),
      confidence: 'normal',
      priorityScore: Math.max(1, 1000 - alert.priorityRank),
      priorityRank: alert.priorityRank,
      availableActions: actions.length > 0 ? actions : ['DISMISS', 'SNOOZE'],
      unitValue:
        alert.quantity > 0
          ? Math.round(alert.valueAtRisk / alert.quantity)
          : null,
      potentialValue: alert.valueAtRisk,
      returnRecoveryRate: 1.0,
      discountRecoveryRate: 0.7,
      maxDiscountPercent: null,
      discountAllowed: actions.includes('DISCOUNTED'),
      discountRestrictionReason: actions.includes('DISCOUNTED')
        ? null
        : 'Discounting is not permitted by Module B rules.',
      category: 'DECISION_REQUIRED',
      status: 'PENDING',
      snoozeUntil: null,
      lastSnoozedUntil: null,
      wasSnoozed: false,
      actedAt: null,
      actedQuantity: null,
      financialImpact: null,
      note: null,
    };
  },
};

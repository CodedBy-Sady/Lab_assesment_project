/**
 * Adapter between Module B (Risk Analysis & Decision Engine) outputs
 * and Module C's persistent decision tracking store.
 *
 * IMPORTANT:
 * - This adapter does NOT compute expiry risk, sales velocity, cutoff dates,
 *   or priority rankings. It preserves whatever Module B supplies.
 * - Supports both rich Module B decision payloads and the minimal shared
 *   `Alert` interface defined in `src/shared/types/types.ts`.
 */

const ACTION_ALIAS = {
  returned: 'RETURNED',
  return: 'RETURNED',
  discounted: 'DISCOUNTED',
  discount: 'DISCOUNTED',
  dismiss: 'DISMISS',
  dismissed: 'DISMISS',
  snooze: 'SNOOZE',
  snoozed: 'SNOOZE',
};

function normalizeAction(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (
    upper === 'RETURNED' ||
    upper === 'DISCOUNTED' ||
    upper === 'DISMISS' ||
    upper === 'SNOOZE'
  ) {
    return upper;
  }
  return ACTION_ALIAS[raw.trim().toLowerCase()] || null;
}

function inferUrgencyFromState(state) {
  if (state === 'ActToday') return 'High';
  if (state === 'DiscountOnly') return 'Medium';
  return 'Low';
}

export function adaptModuleBDecisionItem(raw, cycleId) {
  const actionsRaw = Array.isArray(raw.availableActions)
    ? raw.availableActions
    : Array.isArray(raw.options)
      ? raw.options
      : [];

  const availableActions = Array.from(
    new Set(actionsRaw.map(normalizeAction).filter(Boolean)),
  );

  // Always allow Dismiss & Snooze if Module B returned a decision item with actions,
  // unless Module B explicitly omits them from `availableActions`.
  const resolvedActions = Array.isArray(raw.availableActions)
    ? availableActions
    : availableActions.length > 0
      ? Array.from(new Set([...availableActions, 'DISMISS', 'SNOOZE']))
      : ['DISMISS', 'SNOOZE'];

  const potentialValue =
    raw.potentialValue !== undefined
      ? raw.potentialValue
      : raw.valueAtRisk !== undefined
        ? raw.valueAtRisk
        : null;

  const quantity = Number.isFinite(Number(raw.quantity))
    ? Number(raw.quantity)
    : 0;

  const unitValue =
    raw.unitValue !== undefined
      ? raw.unitValue
      : potentialValue !== null && quantity > 0
        ? Math.round(potentialValue / quantity)
        : null;

  return {
    decisionId: raw.decisionId || `DEC-${raw.batchId || raw.productId}`,
    decisionCycleId: raw.decisionCycleId || cycleId,
    productId: raw.productId || raw.batchId,
    sku: raw.sku || null,
    batchId: raw.batchId || raw.productId,
    productName: raw.productName,
    strength: raw.strength || null,
    quantity,
    unit: raw.unit || 'units',
    expiryDate: raw.expiryDate,
    supplier: raw.supplier || 'Unknown',
    riskStatus: raw.riskStatus || raw.state || 'ActToday',
    riskReason: raw.riskReason || raw.reason || '',
    salesStatus: raw.salesStatus || 'Unknown',
    returnAccepted:
      typeof raw.returnAccepted === 'boolean' ? raw.returnAccepted : true,
    returnDeadline: raw.returnDeadline || raw.deadline || null,
    returnDeadlineStatus: raw.returnDeadlineStatus || 'OPEN',
    returnDinBaki:
      typeof raw.returnDinBaki === 'number' ? raw.returnDinBaki : null,
    dinBaki: typeof raw.dinBaki === 'number' ? raw.dinBaki : null,
    urgency: raw.urgency || inferUrgencyFromState(raw.state),
    confidence: raw.confidence === 'low' ? 'low' : 'normal',
    priorityScore:
      typeof raw.priorityScore === 'number'
        ? raw.priorityScore
        : typeof raw.priorityRank === 'number'
          ? Math.max(1, 1000 - raw.priorityRank)
          : 50,
    priorityRank: typeof raw.priorityRank === 'number' ? raw.priorityRank : 999,
    availableActions: resolvedActions,
    unitValue,
    potentialValue,
    returnRecoveryRate:
      typeof raw.returnRecoveryRate === 'number' ? raw.returnRecoveryRate : 1.0,
    discountRecoveryRate:
      typeof raw.discountRecoveryRate === 'number'
        ? raw.discountRecoveryRate
        : 0.7,
    maxDiscountPercent:
      typeof raw.maxDiscountPercent === 'number'
        ? raw.maxDiscountPercent
        : null,
    discountAllowed:
      typeof raw.discountAllowed === 'boolean'
        ? raw.discountAllowed
        : resolvedActions.includes('DISCOUNTED'),
    discountRestrictionReason: raw.discountRestrictionReason || null,
    category: 'DECISION_REQUIRED',
  };
}

export function adaptModuleBWatchItem(raw) {
  return {
    watchId: raw.watchId || `WCH-${raw.batchId || raw.productId}`,
    productId: raw.productId || raw.batchId,
    sku: raw.sku || null,
    batchId: raw.batchId || raw.productId,
    productName: raw.productName,
    strength: raw.strength || null,
    quantity: Number(raw.quantity || 0),
    unit: raw.unit || 'units',
    expiryDate: raw.expiryDate,
    supplier: raw.supplier || 'Unknown',
    riskStatus: raw.riskStatus || raw.state || 'Watch',
    watchCategory: raw.watchCategory || 'Slow Moving',
    riskReason: raw.riskReason || raw.reason || '',
    salesStatus: raw.salesStatus || 'Slow Moving',
    estimatedStockValue:
      raw.estimatedStockValue !== undefined
        ? raw.estimatedStockValue
        : raw.valueAtRisk !== undefined
          ? raw.valueAtRisk
          : null,
    expectedNextAction: raw.expectedNextAction || null,
    expectedDeadline: raw.expectedDeadline || raw.deadline || null,
    category: 'WATCH',
  };
}

/**
 * Sorts Module B decision items strictly by Module B's priority fields
 * (priorityScore descending, fallback to priorityRank ascending).
 */
export function sortByModuleBPriority(items) {
  return [...items].sort((a, b) => {
    if (
      typeof a.priorityScore === 'number' &&
      typeof b.priorityScore === 'number' &&
      a.priorityScore !== b.priorityScore
    ) {
      return b.priorityScore - a.priorityScore;
    }
    return (a.priorityRank ?? 999) - (b.priorityRank ?? 999);
  });
}

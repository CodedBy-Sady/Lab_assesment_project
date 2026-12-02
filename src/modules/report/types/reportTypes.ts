import type { State } from '../../../shared/types/types';

export type DecisionActionType =
  'RETURNED' | 'DISCOUNTED' | 'DISMISS' | 'SNOOZE';

export type UrgencyLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export type ReturnDeadlineStatus =
  'OPEN' | 'APPROACHING' | 'PASSED' | 'NOT_ACCEPTED';

export type DecisionStatus =
  | 'PENDING'
  | 'RETURNED'
  | 'DISCOUNTED'
  | 'DISMISSED'
  | 'SNOOZED'
  | 'RESOLVED_BY_ENGINE';

export interface FinancialImpact {
  stockValue: number;
  actualSavings: number;
  estimatedLoss: number;
}

export interface DecisionItem {
  decisionId: string;
  decisionCycleId: string;
  productId: string;
  sku: string | null;
  batchId: string;
  productName: string;
  strength: string | null;
  quantity: number;
  unit: string;
  expiryDate: string;
  supplier: string;
  riskStatus: State;
  riskReason: string;
  salesStatus: string;
  returnAccepted: boolean;
  returnDeadline: string | null;
  returnDeadlineStatus: ReturnDeadlineStatus;
  returnDinBaki: number | null;
  dinBaki: number | null;
  urgency: UrgencyLevel;
  confidence: 'normal' | 'low';
  priorityScore: number;
  priorityRank: number;
  availableActions: DecisionActionType[];
  unitValue: number | null;
  potentialValue: number | null;
  returnRecoveryRate: number;
  discountRecoveryRate: number;
  maxDiscountPercent: number | null;
  discountAllowed: boolean;
  discountRestrictionReason: string | null;
  category: 'DECISION_REQUIRED';
  status: DecisionStatus;
  snoozeUntil: string | null;
  lastSnoozedUntil: string | null;
  wasSnoozed: boolean;
  actedAt: string | null;
  actedQuantity: number | null;
  financialImpact: FinancialImpact | null;
  note: string | null;
}

export interface WatchItem {
  watchId: string;
  productId: string;
  sku: string | null;
  batchId: string;
  productName: string;
  strength: string | null;
  quantity: number;
  unit: string;
  expiryDate: string;
  supplier: string;
  riskStatus: State;
  watchCategory: string;
  riskReason: string;
  salesStatus: string;
  estimatedStockValue: number | null;
  expectedNextAction: string | null;
  expectedDeadline: string | null;
  category: 'WATCH';
}

export interface InventoryItem {
  productId: string;
  sku: string | null;
  batchId: string;
  productName: string;
  strength: string | null;
  quantity: number;
  unit: string;
  expiryDate: string;
  supplier: string;
  stockStatus: 'In Stock' | 'Low Stock' | 'Expired' | 'Out of Stock';
  riskStatus: State;
  salesStatus: string;
  unitValue: number | null;
}

export interface DecisionHistoryEntry {
  historyId: string;
  decisionId: string;
  decisionCycleId: string;
  productId: string;
  sku: string | null;
  batchId: string;
  productName: string;
  strength: string | null;
  supplier: string;
  actionType: 'RETURNED' | 'DISCOUNTED' | 'DISMISSED' | 'SNOOZED';
  quantity: number;
  unit: string;
  decisionDate: string;
  timestamp: string;
  snoozeUntil: string | null;
  financialImpact: FinancialImpact | null;
  note: string | null;
  status: 'COMPLETED' | 'DISMISSED' | 'SNOOZED';
}

export interface AppSettings {
  maxVisibleDecisions: number;
  pharmacyTimeZone: string;
}

export interface DashboardSummary {
  decisionsToday: number;
  urgentDecisions: number;
  watchItems: number;
  completedToday: number;
  potentialValueAtRisk: number | null;
}

export interface DashboardResponse {
  currentDate: string;
  cycleId: string;
  settings: AppSettings;
  summary: DashboardSummary;
  topDecisions: DecisionItem[];
  totalDecisionsCount: number;
  shownDecisionsCount: number;
  remainingCount: number;
  watchPreview: WatchItem[];
  recentActivity: DecisionHistoryEntry[];
}

export interface TodayDecisionsResponse {
  currentDate: string;
  cycleId: string;
  visibleLimit: number;
  totalCount: number;
  shownCount: number;
  remainingCount: number;
  items: DecisionItem[];
}

export interface AllDecisionsResponse {
  currentDate: string;
  cycleId: string;
  totalCount: number;
  items: DecisionItem[];
}

export interface WatchListResponse {
  currentDate: string;
  totalCount: number;
  filteredCount: number;
  items: WatchItem[];
  suppliers: string[];
  expiryMonths: string[];
}

export interface DecisionActionPayload {
  action: DecisionActionType;
  decisionCycleId?: string;
  quantity?: number;
  snoozeUntil?: string;
  note?: string;
}

export interface DecisionActionResponse {
  success: boolean;
  decision: DecisionItem;
  historyEntry: DecisionHistoryEntry;
  currentDate: string;
}

export interface DecisionHistoryResponse {
  totalCount: number;
  filteredCount: number;
  items: DecisionHistoryEntry[];
  suppliers: string[];
}

export interface InventorySearchParams {
  q?: string;
  filter?: 'all' | 'at_risk' | 'watch' | 'expiring_soon' | 'expired';
  supplier?: string;
  sortBy?: 'productName' | 'quantity' | 'expiryDate' | 'supplier';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface InventorySearchResponse {
  totalRegisterCount: number;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: InventoryItem[];
  suppliers: string[];
}

export type FinancialRange = 'today' | 'week' | 'month' | 'custom';

export interface FinancialSummaryResponse {
  range: FinancialRange;
  startDate: string;
  endDate: string;
  currency: 'BDT';
  symbol: '৳';
  returnedStockValue: number | null;
  discountedStockValue: number | null;
  actualSavings: number | null;
  potentialSavings: number | null;
  estimatedLoss: number | null;
  potentialValueAtRisk: number | null;
  breakdown: {
    pendingDecisionsValueAtRisk: number | null;
    watchItemsValueAtRisk: number | null;
    discountMarkdownLoss: number;
    expiredStockLoss: number | null;
    confirmedReturnsCount: number;
    confirmedDiscountsCount: number;
  };
}

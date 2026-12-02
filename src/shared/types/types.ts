export type State = 'Safe' | 'Watch' | 'ActToday' | 'DiscountOnly' | 'Lost';

export interface Batch {
  productName: string;
  batchId: string;
  quantity: number;
  expiryDate: string;
  supplier: string;
  returnCutoffDays: number;
  discountAllowed: boolean;
  salesSpeed: number;
}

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

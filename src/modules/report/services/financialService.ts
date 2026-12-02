import { apiRequest } from './apiClient';
import { syncModuleABToBackend } from './liveEngineSync';
import type {
  FinancialRange,
  FinancialSummaryResponse,
} from '../types/reportTypes';

export interface FinancialSummaryParams {
  range?: FinancialRange;
  startDate?: string;
  endDate?: string;
}

export const FinancialService = {
  async getFinancialSummary(
    params: FinancialSummaryParams = {},
  ): Promise<FinancialSummaryResponse> {
    await syncModuleABToBackend();
    const query = new URLSearchParams();
    if (params.range) query.set('range', params.range);
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    const qs = query.toString();
    return apiRequest<FinancialSummaryResponse>(
      `/api/financial-summary${qs ? `?${qs}` : ''}`,
    );
  },
};

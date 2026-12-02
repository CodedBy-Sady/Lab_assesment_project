import { apiRequest } from './apiClient';
import { syncModuleABToBackend } from './liveEngineSync';
import { moduleBAdapter } from './moduleBAdapter';
import type {
  AllDecisionsResponse,
  AppSettings,
  DashboardResponse,
  DecisionActionPayload,
  DecisionActionResponse,
  DecisionHistoryResponse,
  TodayDecisionsResponse,
  WatchListResponse,
} from '../types/reportTypes';

export interface WatchQueryParams {
  filter?: 'all' | 'slow_moving' | 'expiring_soon';
  supplier?: string;
  expiryMonth?: string;
}

export interface HistoryQueryParams {
  status?: 'ALL' | 'RETURNED' | 'DISCOUNTED' | 'DISMISSED' | 'SNOOZED';
  supplier?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}

export const DecisionService = {
  async getDashboard(): Promise<DashboardResponse> {
    await syncModuleABToBackend();
    const data = await apiRequest<DashboardResponse>('/api/dashboard');
    return {
      ...data,
      topDecisions: data.topDecisions.map(moduleBAdapter.adaptDecision),
    };
  },

  async getTodayDecisions(): Promise<TodayDecisionsResponse> {
    await syncModuleABToBackend();
    const data = await apiRequest<TodayDecisionsResponse>(
      '/api/decisions/today',
    );
    return {
      ...data,
      items: data.items.map(moduleBAdapter.adaptDecision),
    };
  },

  async getAllDecisions(): Promise<AllDecisionsResponse> {
    await syncModuleABToBackend();
    const data = await apiRequest<AllDecisionsResponse>('/api/decisions/all');
    return {
      ...data,
      items: data.items.map(moduleBAdapter.adaptDecision),
    };
  },

  async getWatchItems(
    params: WatchQueryParams = {},
  ): Promise<WatchListResponse> {
    await syncModuleABToBackend();
    const query = new URLSearchParams();
    if (params.filter) query.set('filter', params.filter);
    if (params.supplier) query.set('supplier', params.supplier);
    if (params.expiryMonth) query.set('expiryMonth', params.expiryMonth);
    const qs = query.toString();
    return apiRequest<WatchListResponse>(
      `/api/decisions/watch${qs ? `?${qs}` : ''}`,
    );
  },

  async recordDecisionAction(
    decisionId: string,
    payload: DecisionActionPayload,
  ): Promise<DecisionActionResponse> {
    return apiRequest<DecisionActionResponse>(
      `/api/decisions/${encodeURIComponent(decisionId)}/action`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async getDecisionHistory(
    params: HistoryQueryParams = {},
  ): Promise<DecisionHistoryResponse> {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.supplier) query.set('supplier', params.supplier);
    if (params.search) query.set('search', params.search);
    if (params.startDate) query.set('startDate', params.startDate);
    if (params.endDate) query.set('endDate', params.endDate);
    const qs = query.toString();
    return apiRequest<DecisionHistoryResponse>(
      `/api/decisions/history${qs ? `?${qs}` : ''}`,
    );
  },

  async getSettings(): Promise<AppSettings> {
    return apiRequest<AppSettings>('/api/settings');
  },

  async updateSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
    return apiRequest<AppSettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  },
};

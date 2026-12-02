import { apiRequest } from './apiClient';
import { syncModuleABToBackend } from './liveEngineSync';
import type {
  InventorySearchParams,
  InventorySearchResponse,
} from '../types/reportTypes';

export const InventoryService = {
  async searchInventory(
    params: InventorySearchParams = {},
  ): Promise<InventorySearchResponse> {
    await syncModuleABToBackend();
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.filter) query.set('filter', params.filter);
    if (params.supplier) query.set('supplier', params.supplier);
    if (params.sortBy) query.set('sortBy', params.sortBy);
    if (params.sortDir) query.set('sortDir', params.sortDir);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return apiRequest<InventorySearchResponse>(
      `/api/inventory/search${qs ? `?${qs}` : ''}`,
    );
  },
};

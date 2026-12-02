import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { InventoryService } from '../services/inventoryService';
import type {
  InventoryItem,
  InventorySearchParams,
} from '../types/reportTypes';
import { formatDateLong } from '../utils/formatters';

type InventoryFilter = NonNullable<InventorySearchParams['filter']>;
type SortField = NonNullable<InventorySearchParams['sortBy']>;

const FILTER_TABS: Array<{ id: InventoryFilter; label: string }> = [
  { id: 'all', label: 'All Products' },
  { id: 'at_risk', label: 'At Risk' },
  { id: 'watch', label: 'Watch' },
  { id: 'expiring_soon', label: 'Expiring Soon' },
  { id: 'expired', label: 'Expired' },
];

const RISK_BADGE: Record<string, string> = {
  ActToday: 'bg-rose-100 text-rose-800',
  DiscountOnly: 'bg-sky-100 text-sky-800',
  Watch: 'bg-amber-100 text-amber-800',
  Safe: 'bg-emerald-100 text-emerald-800',
  Lost: 'bg-slate-200 text-slate-800',
};

const STOCK_BADGE: Record<string, string> = {
  'In Stock': 'bg-emerald-50 text-emerald-700',
  'Low Stock': 'bg-amber-50 text-amber-800',
  Expired: 'bg-rose-100 text-rose-800',
  'Out of Stock': 'bg-slate-100 text-slate-600',
};

export function InventoryPage() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [totalRegisterCount, setTotalRegisterCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const [supplier, setSupplier] = useState('all');
  const [sortBy, setSortBy] = useState<SortField>('productName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [initialLoading, setInitialLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadInventory = useCallback(async () => {
    setError(null);
    setSearching(true);
    try {
      const res = await InventoryService.searchInventory({
        q: debouncedQuery || undefined,
        filter,
        supplier,
        sortBy,
        sortDir,
        page,
        pageSize: 12,
      });
      setItems(res.items);
      setSuppliers(res.suppliers);
      setTotalRegisterCount(res.totalRegisterCount);
      setTotalCount(res.totalCount);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to search inventory register.',
      );
    } finally {
      setInitialLoading(false);
      setSearching(false);
    }
  }, [debouncedQuery, filter, supplier, sortBy, sortDir, page]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  function toggleSort(field: SortField) {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
    setPage(1);
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Inventory Register"
        subtitle="Search and view the complete pharmacy product register, including safe and at-risk stock."
        badge={
          !initialLoading && !error ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {totalRegisterCount} total products
            </span>
          ) : undefined
        }
      />

      {/* Search & Filters */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by product name, ID, SKU, strength, or supplier..."
              aria-label="Search inventory"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 pr-20 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
            />
            {searching && !initialLoading && (
              <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-emerald-700">
                Searching...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="inventory-supplier"
              className="text-xs font-medium text-slate-600"
            >
              Supplier:
            </label>
            <select
              id="inventory-supplier"
              value={supplier}
              onChange={(e) => {
                setSupplier(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilter(tab.id);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {initialLoading && <LoadingState label="Loading inventory register..." />}

      {!initialLoading && error && (
        <ErrorState
          title="Could not load inventory"
          message={error}
          onRetry={loadInventory}
        />
      )}

      {!initialLoading && !error && items.length === 0 && (
        <EmptyState
          title="No products found"
          description="Try adjusting your search keywords, supplier, or status filter."
          action={
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedQuery('');
                setFilter('all');
                setSupplier('all');
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear Search & Filters
            </button>
          }
        />
      )}

      {!initialLoading && !error && items.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('productName')}
                      className="flex items-center gap-1 hover:text-slate-900"
                    >
                      Product{' '}
                      {sortBy === 'productName'
                        ? sortDir === 'asc'
                          ? '↑'
                          : '↓'
                        : ''}
                    </button>
                  </th>
                  <th className="px-4 py-3">ID / SKU</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('quantity')}
                      className="flex items-center gap-1 hover:text-slate-900"
                    >
                      Quantity{' '}
                      {sortBy === 'quantity'
                        ? sortDir === 'asc'
                          ? '↑'
                          : '↓'
                        : ''}
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('expiryDate')}
                      className="flex items-center gap-1 hover:text-slate-900"
                    >
                      Expiry Date{' '}
                      {sortBy === 'expiryDate'
                        ? sortDir === 'asc'
                          ? '↑'
                          : '↓'
                        : ''}
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('supplier')}
                      className="flex items-center gap-1 hover:text-slate-900"
                    >
                      Supplier{' '}
                      {sortBy === 'supplier'
                        ? sortDir === 'asc'
                          ? '↑'
                          : '↓'
                        : ''}
                    </button>
                  </th>
                  <th className="px-4 py-3">Stock Status</th>
                  <th className="px-4 py-3">Risk Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr
                    key={`${item.productId}-${item.batchId}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {item.productName}
                      </div>
                      {item.strength && (
                        <div className="text-xs text-slate-500">
                          {item.strength}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-medium text-slate-800">
                        {item.productId}
                      </div>
                      {item.sku && <div>{item.sku}</div>}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.expiryDate
                        ? formatDateLong(item.expiryDate)
                        : 'No batches'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {item.supplier}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          STOCK_BADGE[item.stockStatus] ??
                          'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.stockStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          RISK_BADGE[item.riskStatus] ??
                          'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.riskStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-slate-100 md:hidden">
            {items.map((item) => (
              <div
                key={`${item.productId}-${item.batchId}`}
                className="space-y-2 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {item.productName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {item.productId}
                      {item.sku ? ` · ${item.sku}` : ''}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      RISK_BADGE[item.riskStatus] ??
                      'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.riskStatus}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    Qty:{' '}
                    <strong className="text-slate-900">
                      {item.quantity} {item.unit}
                    </strong>
                  </div>
                  <div>
                    Supplier:{' '}
                    <strong className="text-slate-900">{item.supplier}</strong>
                  </div>
                  <div>
                    Expiry:{' '}
                    <strong className="text-slate-900">
                      {item.expiryDate
                        ? formatDateLong(item.expiryDate)
                        : 'No batches'}
                    </strong>
                  </div>
                  <div>
                    Stock:{' '}
                    <strong className="text-slate-900">
                      {item.stockStatus}
                    </strong>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {items.length} of {totalCount} matching products (Page{' '}
              {page} of {totalPages})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

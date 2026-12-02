import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { DecisionService } from '../services/decisionService';
import type { DecisionHistoryEntry } from '../types/reportTypes';
import {
  formatBdt,
  formatDateLong,
  formatTimestamp,
} from '../utils/formatters';

type HistoryStatusFilter =
  'ALL' | 'RETURNED' | 'DISCOUNTED' | 'DISMISSED' | 'SNOOZED';

const STATUS_TABS: Array<{ id: HistoryStatusFilter; label: string }> = [
  { id: 'ALL', label: 'All Actions' },
  { id: 'RETURNED', label: 'Returned' },
  { id: 'DISCOUNTED', label: 'Discounted' },
  { id: 'DISMISSED', label: 'Dismissed' },
  { id: 'SNOOZED', label: 'Snoozed' },
];

const ACTION_BADGE: Record<string, string> = {
  RETURNED: 'bg-emerald-100 text-emerald-800',
  DISCOUNTED: 'bg-sky-100 text-sky-800',
  DISMISSED: 'bg-slate-100 text-slate-700',
  SNOOZED: 'bg-amber-100 text-amber-800',
};

export function HistoryPage() {
  const [items, setItems] = useState<DecisionHistoryEntry[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  const [status, setStatus] = useState<HistoryStatusFilter>('ALL');
  const [supplier, setSupplier] = useState('all');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setError(null);
    try {
      const res = await DecisionService.getDecisionHistory({
        status,
        supplier,
        search: search.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setItems(res.items);
      setSuppliers(res.suppliers);
      setTotalCount(res.totalCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load decision history.',
      );
    } finally {
      setLoading(false);
    }
  }, [status, supplier, search, startDate, endDate]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function resetFilters() {
    setStatus('ALL');
    setSupplier('all');
    setSearch('');
    setStartDate('');
    setEndDate('');
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Decision History"
        subtitle="Audit log of recorded returns, discounts, dismissals, and snooze schedules. Snoozed items are not treated as completed."
        badge={
          !loading && !error ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {totalCount} records
            </span>
          ) : undefined
        }
      />

      {/* Filters */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatus(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                status === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="history-search"
              className="block text-xs font-medium text-slate-600"
            >
              Product Name / ID
            </label>
            <input
              id="history-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="history-supplier"
              className="block text-xs font-medium text-slate-600"
            >
              Supplier
            </label>
            <select
              id="history-supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="history-start"
              className="block text-xs font-medium text-slate-600"
            >
              From Date
            </label>
            <input
              id="history-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="history-end"
              className="block text-xs font-medium text-slate-600"
            >
              To Date
            </label>
            <input
              id="history-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {loading && <LoadingState label="Loading decision history..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load Decision History"
          message={error}
          onRetry={() => {
            setLoading(true);
            loadHistory();
          }}
        />
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="No decision history matches your filters"
          description="Recorded actions and snooze events appear here automatically."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          }
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Decision Type</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Decision Date</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Financial Impact</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((entry) => (
                  <tr key={entry.historyId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {entry.productName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {entry.productId} · {entry.decisionCycleId}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          ACTION_BADGE[entry.actionType] ??
                          'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {entry.actionType}
                      </span>
                      {entry.actionType === 'SNOOZED' && entry.snoozeUntil && (
                        <div className="mt-1 text-[11px] font-medium text-amber-700">
                          Until {formatDateLong(entry.snoozeUntil)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      {entry.quantity} {entry.unit}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div>{formatDateLong(entry.decisionDate)}</div>
                      <div className="text-slate-400">
                        {formatTimestamp(entry.timestamp)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {entry.supplier}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {entry.financialImpact ? (
                        <div>
                          <div className="font-semibold text-emerald-700">
                            Saved:{' '}
                            {formatBdt(entry.financialImpact.actualSavings)}
                          </div>
                          <div className="text-slate-500">
                            Stock: {formatBdt(entry.financialImpact.stockValue)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not available</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {entry.status === 'SNOOZED' ? (
                        <span className="text-amber-700">
                          Snoozed (Pending)
                        </span>
                      ) : entry.status === 'DISMISSED' ? (
                        <span className="text-slate-600">Dismissed</span>
                      ) : (
                        <span className="text-emerald-700">Completed</span>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                      {entry.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet cards */}
          <div className="divide-y divide-slate-100 lg:hidden">
            {items.map((entry) => (
              <div key={entry.historyId} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {entry.productName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {entry.productId} · {entry.supplier}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      ACTION_BADGE[entry.actionType] ??
                      'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {entry.actionType}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div>
                    Qty:{' '}
                    <strong className="text-slate-900">
                      {entry.quantity} {entry.unit}
                    </strong>
                  </div>
                  <div>
                    Date:{' '}
                    <strong className="text-slate-900">
                      {formatDateLong(entry.decisionDate)}
                    </strong>
                  </div>
                  <div>
                    Savings:{' '}
                    <strong className="text-emerald-700">
                      {entry.financialImpact
                        ? formatBdt(entry.financialImpact.actualSavings)
                        : 'Not available'}
                    </strong>
                  </div>
                  <div>
                    Status:{' '}
                    <strong className="text-slate-900">
                      {entry.status === 'SNOOZED'
                        ? 'Snoozed (Pending)'
                        : entry.status}
                    </strong>
                  </div>
                </div>
                {entry.snoozeUntil && (
                  <div className="text-xs font-medium text-amber-700">
                    Snoozed until {formatDateLong(entry.snoozeUntil)}
                  </div>
                )}
                {entry.note && (
                  <p className="text-xs text-slate-600">Note: {entry.note}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

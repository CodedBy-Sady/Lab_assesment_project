import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { DecisionService } from '../services/decisionService';
import type { WatchItem } from '../types/reportTypes';
import {
  formatBdt,
  formatDateLong,
  formatMonthYear,
} from '../utils/formatters';

type WatchFilter = 'all' | 'slow_moving' | 'expiring_soon';

export function WatchPage() {
  const [items, setItems] = useState<WatchItem[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [expiryMonths, setExpiryMonths] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);

  const [filter, setFilter] = useState<WatchFilter>('all');
  const [supplier, setSupplier] = useState<string>('all');
  const [expiryMonth, setExpiryMonth] = useState<string>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWatch = useCallback(async () => {
    setError(null);
    try {
      const res = await DecisionService.getWatchItems({
        filter,
        supplier,
        expiryMonth,
      });
      setItems(res.items);
      setSuppliers(res.suppliers);
      setExpiryMonths(res.expiryMonths);
      setTotalCount(res.totalCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load Watch items.',
      );
    } finally {
      setLoading(false);
    }
  }, [filter, supplier, expiryMonth]);

  useEffect(() => {
    loadWatch();
  }, [loadWatch]);

  return (
    <section className="space-y-6">
      <PageHeader
        title="Watch List"
        subtitle="Non-urgent risk items classified by Module B. These move to Today's Decisions automatically if they become urgent."
        badge={
          !loading && !error ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              {totalCount} on watch
            </span>
          ) : undefined
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'All Watch Items' },
              { id: 'slow_moving', label: 'Slow Moving' },
              { id: 'expiring_soon', label: 'Expiring Soon' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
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

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="watch-supplier"
              className="text-xs font-medium text-slate-600"
            >
              Supplier:
            </label>
            <select
              id="watch-supplier"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="watch-expiry-month"
              className="text-xs font-medium text-slate-600"
            >
              Expiry Month:
            </label>
            <select
              id="watch-expiry-month"
              value={expiryMonth}
              onChange={(e) => setExpiryMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Months</option>
              {expiryMonths.map((month) => (
                <option key={month} value={month}>
                  {formatMonthYear(month)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading && <LoadingState label="Loading Watch items..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load Watch list"
          message={error}
          onRetry={() => {
            setLoading(true);
            loadWatch();
          }}
        />
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="No matching Watch items"
          description="No non-urgent risk products match your selected filters."
          action={
            (filter !== 'all' ||
              supplier !== 'all' ||
              expiryMonth !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSupplier('all');
                  setExpiryMonth('all');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Reset Filters
              </button>
            )
          }
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.watchId}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      {item.productName}
                    </h2>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      {item.watchCategory}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.productId}
                    {item.sku ? ` · ${item.sku}` : ''} · Batch {item.batchId}
                  </p>
                </div>

                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">
                    Est. Stock Value
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {formatBdt(item.estimatedStockValue)}
                  </div>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
                <div>
                  <dt className="font-medium text-slate-500">Quantity</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {item.quantity} {item.unit}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Expiry</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {formatMonthYear(item.expiryDate)}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Supplier</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {item.supplier}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Sales Speed</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {item.salesStatus}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Reason: </span>
                {item.riskReason}
              </p>

              {(item.expectedNextAction || item.expectedDeadline) && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
                  {item.expectedNextAction && (
                    <span>
                      <strong className="text-slate-800">Next Review:</strong>{' '}
                      {item.expectedNextAction}
                    </span>
                  )}
                  {item.expectedDeadline && (
                    <span className="ml-2">
                      (Expected by {formatDateLong(item.expectedDeadline)})
                    </span>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

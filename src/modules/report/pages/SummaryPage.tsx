import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { SummaryCard } from '../components/SummaryCard';
import { FinancialService } from '../services/financialService';
import type {
  FinancialRange,
  FinancialSummaryResponse,
} from '../types/reportTypes';
import { formatBdt, formatDateLong } from '../utils/formatters';

const RANGE_TABS: Array<{ id: FinancialRange; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom Date Range' },
];

export function SummaryPage() {
  const [range, setRange] = useState<FinancialRange>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [data, setData] = useState<FinancialSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setError(null);
    try {
      const res = await FinancialService.getFinancialSummary({
        range,
        startDate: range === 'custom' ? customStart || undefined : undefined,
        endDate: range === 'custom' ? customEnd || undefined : undefined,
      });
      setData(res);
      if (!customStart && res.startDate) setCustomStart(res.startDate);
      if (!customEnd && res.endDate) setCustomEnd(res.endDate);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load financial summary.',
      );
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd]);

  useEffect(() => {
    if (range === 'custom' && (!customStart || !customEnd)) return;
    loadSummary();
  }, [range, customStart, customEnd, loadSummary]);

  return (
    <section className="space-y-6">
      <PageHeader
        title="Financial Summary"
        subtitle="Track confirmed returns, discounted recoveries, actual savings, estimated losses, and stock value at risk."
      />

      {/* Date Range Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {RANGE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRange(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                range === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {range === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="fin-start" className="font-medium text-slate-600">
              From:
            </label>
            <input
              id="fin-start"
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
            <label htmlFor="fin-end" className="font-medium text-slate-600">
              To:
            </label>
            <input
              id="fin-end"
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        ) : (
          data && (
            <div className="text-xs font-medium text-slate-500">
              Period: {formatDateLong(data.startDate)} –{' '}
              {formatDateLong(data.endDate)}
            </div>
          )
        )}
      </div>

      {loading && <LoadingState label="Calculating financial summary..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load Financial Summary"
          message={error}
          onRetry={() => {
            setLoading(true);
            loadSummary();
          }}
        />
      )}

      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SummaryCard
              label="Returned Stock Value"
              value={formatBdt(data.returnedStockValue)}
              subtitle={`${data.breakdown.confirmedReturnsCount} confirmed returns in period`}
              tone="emerald"
            />
            <SummaryCard
              label="Discounted Stock Value"
              value={formatBdt(data.discountedStockValue)}
              subtitle={`${data.breakdown.confirmedDiscountsCount} confirmed discounts in period`}
              tone="sky"
            />
            <SummaryCard
              label="Actual Savings"
              value={formatBdt(data.actualSavings)}
              subtitle="Recovered from confirmed returns & discount sales"
              tone="emerald"
            />
            <SummaryCard
              label="Potential Savings"
              value={formatBdt(data.potentialSavings)}
              subtitle="Projected recovery on active pending decisions"
              tone="sky"
            />
            <SummaryCard
              label="Estimated Loss"
              value={formatBdt(data.estimatedLoss)}
              subtitle="Discount markdowns + expired stock loss"
              tone="rose"
            />
            <SummaryCard
              label="Potential Stock Value at Risk"
              value={formatBdt(data.potentialValueAtRisk)}
              subtitle="Current unresolved decision & watch inventory"
              tone="amber"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="text-base font-semibold text-slate-900">
              Financial Breakdown (BDT)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              All values are calculated on the backend. Returns are counted only
              after confirmation, and discounted stock is counted at actual
              recovered value rather than full original stock value.
            </p>

            <dl className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600">
                  Active Pending Decisions Value at Risk
                </dt>
                <dd className="font-semibold text-slate-900">
                  {formatBdt(data.breakdown.pendingDecisionsValueAtRisk)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600">Watch List Stock Value</dt>
                <dd className="font-semibold text-slate-900">
                  {formatBdt(data.breakdown.watchItemsValueAtRisk)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600">
                  Discount Markdown Loss (in period)
                </dt>
                <dd className="font-semibold text-rose-700">
                  {formatBdt(data.breakdown.discountMarkdownLoss)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600">
                  Expired / Lost Inventory Value
                </dt>
                <dd className="font-semibold text-rose-700">
                  {formatBdt(data.breakdown.expiredStockLoss)}
                </dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </section>
  );
}

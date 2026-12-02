import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DecisionActionDialog } from '../components/DecisionActionDialog';
import { DecisionCard } from '../components/DecisionCard';
import { EmptyState } from '../components/EmptyState';
import { SettingsLimitControl } from '../components/SettingsLimitControl';
import { SnoozeDialog } from '../components/SnoozeDialog';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { SummaryCard } from '../components/SummaryCard';
import { useDecisionActions } from '../hooks/useDecisionActions';
import { DecisionService } from '../services/decisionService';
import type { DashboardResponse } from '../types/reportTypes';
import {
  formatBdt,
  formatDateLong,
  formatDateWithWeekday,
  formatMonthYear,
  formatTimestamp,
} from '../utils/formatters';

const ACTIVITY_BADGE: Record<string, string> = {
  RETURNED: 'bg-emerald-100 text-emerald-800',
  DISCOUNTED: 'bg-sky-100 text-sky-800',
  DISMISSED: 'bg-slate-100 text-slate-700',
  SNOOZED: 'bg-amber-100 text-amber-800',
};

export function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await DecisionService.getDashboard();
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load dashboard data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const {
    activeItem,
    activeAction,
    submitting,
    actionError,
    openActionDialog,
    closeDialog,
    submitAction,
  } = useDecisionActions(loadDashboard);

  if (loading) {
    return <LoadingState label="Loading today's pharmacy overview..." />;
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load dashboard"
        message={error || 'No dashboard data returned.'}
        onRetry={() => {
          setLoading(true);
          loadDashboard();
        }}
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
            {formatDateWithWeekday(data.currentDate)}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Good morning, Nusrat
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Here are the products that need your attention today.
          </p>
        </div>

        <SettingsLimitControl
          currentLimit={data.settings.maxVisibleDecisions}
          onUpdated={() => loadDashboard()}
        />
      </header>

      {/* Summary Cards */}
      <section aria-label="Daily summary metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <SummaryCard
            label="Decisions Today"
            value={data.summary.decisionsToday}
            subtitle="Active items needing action"
            tone={data.summary.decisionsToday > 0 ? 'amber' : 'emerald'}
            to="/today"
          />
          <SummaryCard
            label="Urgent Decisions"
            value={data.summary.urgentDecisions}
            subtitle="Critical or high urgency"
            tone={data.summary.urgentDecisions > 0 ? 'rose' : 'emerald'}
            to="/today"
          />
          <SummaryCard
            label="Watch Items"
            value={data.summary.watchItems}
            subtitle="Non-urgent monitoring"
            tone="sky"
            to="/watch"
          />
          <SummaryCard
            label="Completed Today"
            value={data.summary.completedToday}
            subtitle="Returned, discounted, or dismissed"
            tone="emerald"
            to="/history"
          />
          <SummaryCard
            label="Potential Stock Value at Risk"
            value={formatBdt(data.summary.potentialValueAtRisk)}
            subtitle="Decision & watch inventory"
            tone="slate"
            to="/summary"
          />
        </div>
      </section>

      {/* Today's Decisions Section */}
      <section aria-labelledby="dashboard-today-heading" className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="dashboard-today-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Today&apos;s Decisions
            </h2>
            <p className="text-xs text-slate-500">
              Prioritized by Module B risk analysis · Cycle {data.cycleId}
            </p>
          </div>
          {data.totalDecisionsCount > 0 && (
            <Link
              to="/today/all"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View All Decisions ({data.totalDecisionsCount})
            </Link>
          )}
        </div>

        {data.remainingCount > 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-amber-950">
              Showing {data.shownDecisionsCount} of {data.totalDecisionsCount}{' '}
              decisions. {data.remainingCount} more items require attention.
            </p>
            <Link
              to="/today/all"
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
            >
              View All Decisions
            </Link>
          </div>
        )}

        {data.topDecisions.length === 0 ? (
          <EmptyState
            title="You're all caught up! No products need a decision today."
            description="Any snoozed items or new risks from Module B will appear here automatically."
            action={
              <Link
                to="/register"
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Manage Inventory Register
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {data.topDecisions.map((item) => (
              <DecisionCard
                key={item.decisionId}
                item={item}
                submitting={submitting}
                onSelectAction={openActionDialog}
              />
            ))}
          </div>
        )}
      </section>

      {/* Watch Preview + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Watch Section */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Watch List Preview
              </h2>
              <p className="text-xs text-slate-500">
                Non-urgent risk items to monitor before they become critical
              </p>
            </div>
            <Link
              to="/watch"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              View Watch List →
            </Link>
          </div>

          {data.watchPreview.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No non-urgent items currently on Watch.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.watchPreview.map((item) => (
                <li
                  key={item.watchId}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {item.productName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {item.quantity} {item.unit} · {item.supplier} · Exp{' '}
                      {formatMonthYear(item.expiryDate)}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      {item.riskReason}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      {item.watchCategory}
                    </span>
                    <div className="mt-1 text-xs font-semibold text-slate-700">
                      {formatBdt(item.estimatedStockValue)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Activity */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Activity
              </h2>
              <p className="text-xs text-slate-500">
                Latest recorded actions and snooze schedules
              </p>
            </div>
            <Link
              to="/history"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              Decision History →
            </Link>
          </div>

          {data.recentActivity.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No actions recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivity.map((entry) => (
                <li
                  key={entry.historyId}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {entry.productName}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          ACTIVITY_BADGE[entry.actionType] ??
                          'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {entry.actionType}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {entry.quantity} {entry.unit} · {entry.supplier} ·{' '}
                      {formatTimestamp(entry.timestamp)}
                    </div>
                    {entry.actionType === 'SNOOZED' && entry.snoozeUntil && (
                      <div className="mt-0.5 text-xs text-amber-700">
                        Snoozed until {formatDateLong(entry.snoozeUntil)}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-xs font-semibold text-slate-700">
                    {entry.financialImpact &&
                    entry.financialImpact.actualSavings > 0
                      ? `+${formatBdt(entry.financialImpact.actualSavings)}`
                      : '—'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Dialogs */}
      <DecisionActionDialog
        item={activeAction && activeAction !== 'SNOOZE' ? activeItem : null}
        action={activeAction && activeAction !== 'SNOOZE' ? activeAction : null}
        submitting={submitting}
        error={actionError}
        onClose={closeDialog}
        onConfirm={submitAction}
      />

      <SnoozeDialog
        item={activeAction === 'SNOOZE' ? activeItem : null}
        currentDate={data.currentDate}
        submitting={submitting}
        error={actionError}
        onClose={closeDialog}
        onConfirm={submitAction}
      />
    </div>
  );
}

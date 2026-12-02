import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../../shared/components/PageHeader';
import { DecisionActionDialog } from '../components/DecisionActionDialog';
import { DecisionCard } from '../components/DecisionCard';
import { EmptyState } from '../components/EmptyState';
import { SettingsLimitControl } from '../components/SettingsLimitControl';
import { SnoozeDialog } from '../components/SnoozeDialog';
import { ErrorState, LoadingState } from '../components/StatusStateViews';
import { useDecisionActions } from '../hooks/useDecisionActions';
import { DecisionService } from '../services/decisionService';
import type { DecisionItem } from '../types/reportTypes';
import { formatDateWithWeekday } from '../utils/formatters';

interface TodayPageProps {
  showAll?: boolean;
}

export function TodayPage({ showAll = false }: TodayPageProps) {
  const [items, setItems] = useState<DecisionItem[]>([]);
  const [currentDate, setCurrentDate] = useState<string>('');
  const [cycleId, setCycleId] = useState<string>('');
  const [totalCount, setTotalCount] = useState<number>(0);
  const [visibleLimit, setVisibleLimit] = useState<number>(10);
  const [remainingCount, setRemainingCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDecisions = useCallback(async () => {
    setError(null);
    try {
      if (showAll) {
        const [allRes, settings] = await Promise.all([
          DecisionService.getAllDecisions(),
          DecisionService.getSettings(),
        ]);
        setItems(allRes.items);
        setCurrentDate(allRes.currentDate);
        setCycleId(allRes.cycleId);
        setTotalCount(allRes.totalCount);
        setVisibleLimit(settings.maxVisibleDecisions);
        setRemainingCount(0);
      } else {
        const res = await DecisionService.getTodayDecisions();
        setItems(res.items);
        setCurrentDate(res.currentDate);
        setCycleId(res.cycleId);
        setTotalCount(res.totalCount);
        setVisibleLimit(res.visibleLimit);
        setRemainingCount(res.remainingCount);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load today's decisions.",
      );
    } finally {
      setLoading(false);
    }
  }, [showAll]);

  useEffect(() => {
    setLoading(true);
    loadDecisions();
  }, [loadDecisions]);

  const {
    activeItem,
    activeAction,
    submitting,
    actionError,
    openActionDialog,
    closeDialog,
    submitAction,
  } = useDecisionActions(loadDecisions);

  return (
    <section className="space-y-6">
      <PageHeader
        title={showAll ? "All Today's Decisions" : "Today's Decisions"}
        subtitle={
          currentDate
            ? `${formatDateWithWeekday(currentDate)} · Cycle ${cycleId} · Prioritized by Module B`
            : 'Daily expiry risk decisions prioritized by Module B'
        }
        badge={
          !loading && !error ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              {totalCount} pending
            </span>
          ) : undefined
        }
        actions={
          <>
            <SettingsLimitControl
              currentLimit={visibleLimit}
              onUpdated={() => loadDecisions()}
            />
            {showAll ? (
              <Link
                to="/today"
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Show Top {visibleLimit}
              </Link>
            ) : (
              remainingCount > 0 && (
                <Link
                  to="/today/all"
                  className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  View All Decisions
                </Link>
              )
            )}
          </>
        }
      />

      {loading && <LoadingState label="Retrieving today's decisions..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load Today's Decisions"
          message={error}
          onRetry={() => {
            setLoading(true);
            loadDecisions();
          }}
        />
      )}

      {!loading && !error && (
        <>
          {!showAll && remainingCount > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-amber-950">
                Showing {items.length} of {totalCount} decisions.{' '}
                {remainingCount} more items require attention.
              </p>
              <Link
                to="/today/all"
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                View All Decisions
              </Link>
            </div>
          )}

          {items.length === 0 ? (
            <EmptyState
              title="You're all caught up! No products need a decision today."
              description="All urgent expiry decisions for this cycle have been handled or snoozed."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    to="/watch"
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Check Watch List
                  </Link>
                  <Link
                    to="/register"
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Open Register
                  </Link>
                  <Link
                    to="/history"
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View Decision History
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <DecisionCard
                  key={item.decisionId}
                  item={item}
                  submitting={submitting}
                  onSelectAction={openActionDialog}
                />
              ))}
            </div>
          )}
        </>
      )}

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
        currentDate={currentDate}
        submitting={submitting}
        error={actionError}
        onClose={closeDialog}
        onConfirm={submitAction}
      />
    </section>
  );
}

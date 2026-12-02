import { useCallback, useState } from 'react';
import {
  getBatches,
  returnToSupplier,
} from '../../data/services/registerService';
import { todayString } from '../../data/utils/dates';
import { useToast } from '../components/ToastProvider';
import { DecisionService } from '../services/decisionService';
import type { DecisionActionType, DecisionItem } from '../types/reportTypes';
import { formatDateLong } from '../utils/formatters';

export function useDecisionActions(onSuccessRefresh: () => Promise<void>) {
  const { showToast } = useToast();
  const [activeItem, setActiveItem] = useState<DecisionItem | null>(null);
  const [activeAction, setActiveAction] = useState<DecisionActionType | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const openActionDialog = useCallback(
    (item: DecisionItem, action: DecisionActionType) => {
      setActiveItem(item);
      setActiveAction(action);
      setActionError(null);
    },
    [],
  );

  const closeDialog = useCallback(() => {
    if (submitting) return;
    setActiveItem(null);
    setActiveAction(null);
    setActionError(null);
  }, [submitting]);

  const submitAction = useCallback(
    async (payload: {
      quantity?: number;
      snoozeUntil?: string;
      note?: string;
    }) => {
      if (!activeItem || !activeAction || submitting) return;
      setSubmitting(true);
      setActionError(null);

      try {
        const qty = payload.quantity ?? activeItem.quantity;

        // Pre-validate against Module A batch if the batch lives in Module A storage
        const moduleABatch =
          activeAction === 'RETURNED'
            ? getBatches().find((b) => b.id === activeItem.batchId)
            : undefined;

        if (moduleABatch && qty > moduleABatch.quantity) {
          throw new Error(
            `Cannot return ${qty} ${activeItem.unit}; only ${moduleABatch.quantity} remaining in Module A register.`,
          );
        }

        await DecisionService.recordDecisionAction(activeItem.decisionId, {
          action: activeAction,
          decisionCycleId: activeItem.decisionCycleId,
          ...payload,
        });

        // Sync confirmed supplier returns back to Module A inventory & movement log
        if (activeAction === 'RETURNED' && moduleABatch) {
          const today = todayString();
          const result = returnToSupplier(
            {
              batchId: activeItem.batchId,
              quantity: qty,
              date: today,
              note: payload.note ?? null,
            },
            today,
          );
          if (!result.ok) {
            showToast(
              `Saved decision, but Module A stock deduction reported: ${result.errors.map((e) => e.message).join(', ')}`,
              'info',
            );
          }
        }

        let toastMessage = '';
        if (activeAction === 'SNOOZE' && payload.snoozeUntil) {
          toastMessage = `Decision snoozed until ${formatDateLong(payload.snoozeUntil)}.`;
        } else if (activeAction === 'RETURNED') {
          toastMessage = `Recorded return of ${qty} ${activeItem.unit} for ${activeItem.productName}.`;
        } else if (activeAction === 'DISCOUNTED') {
          toastMessage = `Recorded discount for ${qty} ${activeItem.unit} of ${activeItem.productName}.`;
        } else {
          toastMessage = `Dismissed ${activeItem.productName} for this decision cycle.`;
        }

        setActiveItem(null);
        setActiveAction(null);
        await onSuccessRefresh();
        showToast(toastMessage, 'success');
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to save decision. Please try again.';
        setActionError(message);
        showToast(message, 'error');
      } finally {
        setSubmitting(false);
      }
    },
    [activeItem, activeAction, submitting, onSuccessRefresh, showToast],
  );

  return {
    activeItem,
    activeAction,
    submitting,
    actionError,
    openActionDialog,
    closeDialog,
    submitAction,
  };
}

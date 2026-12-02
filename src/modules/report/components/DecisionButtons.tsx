import type { DecisionActionType, DecisionItem } from '../types/reportTypes';

interface DecisionButtonsProps {
  item: DecisionItem;
  disabled?: boolean;
  onSelectAction: (item: DecisionItem, action: DecisionActionType) => void;
}

export function DecisionButtons({
  item,
  disabled = false,
  onSelectAction,
}: DecisionButtonsProps) {
  const canReturn = item.availableActions.includes('RETURNED');
  const canDiscount =
    item.availableActions.includes('DISCOUNTED') && item.discountAllowed;
  const showDisabledDiscount =
    !canDiscount && !item.discountAllowed && item.discountRestrictionReason;
  const canDismiss = item.availableActions.includes('DISMISS');
  const canSnooze = item.availableActions.includes('SNOOZE');

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canReturn && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectAction(item, 'RETURNED')}
            className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Returned
          </button>
        )}

        {canDiscount && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectAction(item, 'DISCOUNTED')}
            className="inline-flex items-center justify-center rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Discounted
          </button>
        )}

        {showDisabledDiscount && (
          <button
            type="button"
            disabled
            title={item.discountRestrictionReason ?? undefined}
            className="inline-flex cursor-not-allowed items-center justify-center rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-400"
          >
            Discounted (Not Allowed)
          </button>
        )}

        {canSnooze && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectAction(item, 'SNOOZE')}
            className="inline-flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Snooze
          </button>
        )}

        {canDismiss && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelectAction(item, 'DISMISS')}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Dismiss
          </button>
        )}
      </div>

      {showDisabledDiscount && (
        <p className="text-xs text-slate-500">
          Discount unavailable: {item.discountRestrictionReason}
        </p>
      )}
    </div>
  );
}

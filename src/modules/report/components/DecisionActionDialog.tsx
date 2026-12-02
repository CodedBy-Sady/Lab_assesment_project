import { useEffect, useState, type FormEvent } from 'react';
import type { DecisionActionType, DecisionItem } from '../types/reportTypes';
import { formatBdt } from '../utils/formatters';

interface DecisionActionDialogProps {
  item: DecisionItem | null;
  action: Exclude<DecisionActionType, 'SNOOZE'> | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (payload: { quantity?: number; note?: string }) => void;
}

const ACTION_COPY: Record<
  Exclude<DecisionActionType, 'SNOOZE'>,
  {
    title: string;
    description: string;
    confirmLabel: string;
    buttonClass: string;
  }
> = {
  RETURNED: {
    title: 'Confirm Stock Return',
    description:
      'Record the quantity returned to the supplier. The confirmed return will be removed from pending decisions and saved to Decision History.',
    confirmLabel: 'Confirm Return',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  DISCOUNTED: {
    title: 'Confirm Discount Action',
    description:
      'Record the quantity placed on discount clearance. Savings are calculated by the backend based on discounted recovery value.',
    confirmLabel: 'Confirm Discount',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  DISMISS: {
    title: 'Dismiss Decision for Current Cycle',
    description:
      'Dismissing removes this item from Today’s Decisions for the current cycle and keeps it in Decision History. It does not delete the product from inventory or block future risk alerts.',
    confirmLabel: 'Confirm Dismiss',
    buttonClass: 'bg-slate-800 hover:bg-slate-900 text-white',
  },
};

export function DecisionActionDialog({
  item,
  action,
  submitting,
  error,
  onClose,
  onConfirm,
}: DecisionActionDialogProps) {
  const [quantity, setQuantity] = useState<string>('1');
  const [note, setNote] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setQuantity(String(item.quantity));
      setNote('');
      setValidationError(null);
    }
  }, [item, action]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    if (item && action) {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [item, action, submitting, onClose]);

  if (!item || !action) return null;

  const copy = ACTION_COPY[action];
  const needsQuantity = action === 'RETURNED' || action === 'DISCOUNTED';
  const parsedQty = Number(quantity);

  const estimatedPreview =
    needsQuantity &&
    typeof item.unitValue === 'number' &&
    Number.isInteger(parsedQty) &&
    parsedQty >= 1 &&
    parsedQty <= item.quantity
      ? action === 'RETURNED'
        ? Math.round(
            parsedQty * item.unitValue * (item.returnRecoveryRate ?? 1),
          )
        : Math.round(
            parsedQty * item.unitValue * (item.discountRecoveryRate ?? 0.7),
          )
      : null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (needsQuantity) {
      if (
        !Number.isInteger(parsedQty) ||
        parsedQty < 1 ||
        parsedQty > item!.quantity
      ) {
        setValidationError(
          `Please enter a whole number between 1 and ${item!.quantity}.`,
        );
        return;
      }
      onConfirm({ quantity: parsedQty, note: note.trim() || undefined });
      return;
    }

    onConfirm({ note: note.trim() || undefined });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="decision-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="decision-dialog-title"
              className="text-lg font-semibold text-slate-900"
            >
              {copy.title}
            </h2>
            <p className="mt-1 text-sm font-medium text-emerald-700">
              {item.productName} · {item.supplier}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600">{copy.description}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {needsQuantity && (
            <div>
              <label
                htmlFor="decision-quantity"
                className="block text-sm font-medium text-slate-700"
              >
                Quantity ({item.unit}, max {item.quantity})
              </label>
              <input
                id="decision-quantity"
                type="number"
                min={1}
                max={item.quantity}
                step={1}
                required
                disabled={submitting}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
              />
              <div className="mt-1.5 text-xs text-slate-500">
                Estimated recovery impact:{' '}
                <span className="font-semibold text-slate-800">
                  {item.unitValue !== null
                    ? formatBdt(estimatedPreview)
                    : 'Not available'}
                </span>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="decision-note"
              className="block text-sm font-medium text-slate-700"
            >
              Note (optional)
            </label>
            <textarea
              id="decision-note"
              rows={2}
              disabled={submitting}
              placeholder="Add an optional note for your records..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-none"
            />
          </div>

          {(validationError || error) && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {validationError || error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-lg px-4 py-2 text-sm font-semibold shadow-2xs disabled:cursor-not-allowed disabled:opacity-60 ${copy.buttonClass}`}
            >
              {submitting ? 'Saving...' : copy.confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

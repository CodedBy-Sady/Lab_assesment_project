import { useEffect, useState, type FormEvent } from 'react';
import type { DecisionItem } from '../types/reportTypes';
import { addDaysToIsoDate, formatDateLong } from '../utils/formatters';

interface SnoozeDialogProps {
  item: DecisionItem | null;
  currentDate: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (payload: { snoozeUntil: string; note?: string }) => void;
}

const PRESETS = [
  { label: '1 day', days: 1 },
  { label: '3 days', days: 3 },
  { label: '7 days', days: 7 },
];

export function SnoozeDialog({
  item,
  currentDate,
  submitting,
  error,
  onClose,
  onConfirm,
}: SnoozeDialogProps) {
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(currentDate)
    ? currentDate
    : addDaysToIsoDate('', 0);
  const tomorrow = addDaysToIsoDate(baseDate, 1);
  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(3);
  const [customDate, setCustomDate] = useState<string>(
    addDaysToIsoDate(baseDate, 3),
  );
  const [note, setNote] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setSelectedPreset(3);
      setCustomDate(addDaysToIsoDate(baseDate, 3));
      setNote('');
      setValidationError(null);
    }
  }, [item, baseDate]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    }
    if (item) {
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
  }, [item, submitting, onClose]);

  if (!item) return null;

  const targetDate =
    selectedPreset === 'custom'
      ? customDate
      : addDaysToIsoDate(baseDate, selectedPreset);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!targetDate || targetDate <= baseDate) {
      setValidationError('Please choose a return date after today.');
      return;
    }

    onConfirm({
      snoozeUntil: targetDate,
      note: note.trim() || undefined,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snooze-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="snooze-dialog-title"
              className="text-lg font-semibold text-slate-900"
            >
              Snooze Decision
            </h2>
            <p className="mt-1 text-sm font-medium text-amber-700">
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

        <p className="mt-2 text-sm text-slate-600">
          Temporarily hide this item from Today’s Decisions. It will reappear
          automatically on the scheduled date if it is still unresolved and at
          risk.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <span className="block text-sm font-medium text-slate-700">
              Snooze duration
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRESETS.map((preset) => {
                const active = selectedPreset === preset.days;
                return (
                  <button
                    key={preset.days}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSelectedPreset(preset.days);
                      setCustomDate(addDaysToIsoDate(baseDate, preset.days));
                    }}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedPreset('custom')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  selectedPreset === 'custom'
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Choose a date
              </button>
            </div>
          </div>

          {selectedPreset === 'custom' && (
            <div>
              <label
                htmlFor="snooze-date-input"
                className="block text-sm font-medium text-slate-700"
              >
                Return date
              </label>
              <input
                id="snooze-date-input"
                type="date"
                min={tomorrow}
                required
                disabled={submitting}
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
              />
            </div>
          )}

          <div className="rounded-lg bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
            Will reappear on:{' '}
            <span className="font-semibold">{formatDateLong(targetDate)}</span>
          </div>

          <div>
            <label
              htmlFor="snooze-note"
              className="block text-sm font-medium text-slate-700"
            >
              Reason / reminder note (optional)
            </label>
            <textarea
              id="snooze-note"
              rows={2}
              disabled={submitting}
              placeholder="e.g., Review after checking supplier"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-200 focus:outline-none"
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
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-2xs hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Confirm Snooze'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

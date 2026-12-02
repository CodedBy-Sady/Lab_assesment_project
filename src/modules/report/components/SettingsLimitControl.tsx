import { useState } from 'react';
import { DecisionService } from '../services/decisionService';
import { useToast } from './ToastProvider';

interface SettingsLimitControlProps {
  currentLimit: number;
  onUpdated: (newLimit: number) => void;
}

const LIMIT_OPTIONS = [5, 10, 15, 20, 30];

export function SettingsLimitControl({
  currentLimit,
  onUpdated,
}: SettingsLimitControlProps) {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  async function handleChange(nextValue: number) {
    if (nextValue === currentLimit || saving) return;
    setSaving(true);
    try {
      const updated = await DecisionService.updateSettings({
        maxVisibleDecisions: nextValue,
      });
      onUpdated(updated.maxVisibleDecisions);
      showToast(
        `Daily display limit set to top ${updated.maxVisibleDecisions} items.`,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update display limit.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
      <label
        htmlFor="daily-limit-select"
        className="font-medium text-slate-600"
      >
        Daily Limit:
      </label>
      <select
        id="daily-limit-select"
        disabled={saving}
        value={currentLimit}
        onChange={(e) => handleChange(Number(e.target.value))}
        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
      >
        {LIMIT_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            Top {opt}
          </option>
        ))}
        {!LIMIT_OPTIONS.includes(currentLimit) && (
          <option value={currentLimit}>Top {currentLimit}</option>
        )}
      </select>
    </div>
  );
}

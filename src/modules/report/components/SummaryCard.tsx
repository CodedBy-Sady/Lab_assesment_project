import { Link } from 'react-router-dom';

type AccentTone = 'slate' | 'rose' | 'amber' | 'emerald' | 'sky';

interface SummaryCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  tone?: AccentTone;
  to?: string;
}

const TONE_MAP: Record<AccentTone, string> = {
  slate: 'border-slate-200 bg-white',
  rose: 'border-rose-200 bg-rose-50/50',
  amber: 'border-amber-200 bg-amber-50/50',
  emerald: 'border-emerald-200 bg-emerald-50/50',
  sky: 'border-sky-200 bg-sky-50/50',
};

const VALUE_TONE_MAP: Record<AccentTone, string> = {
  slate: 'text-slate-900',
  rose: 'text-rose-700',
  amber: 'text-amber-700',
  emerald: 'text-emerald-700',
  sky: 'text-sky-700',
};

export function SummaryCard({
  label,
  value,
  subtitle,
  tone = 'slate',
  to,
}: SummaryCardProps) {
  const card = (
    <div
      className={`rounded-xl border p-4 shadow-2xs transition-shadow ${TONE_MAP[tone]} ${
        to ? 'hover:shadow-sm' : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
        {label}
      </div>
      <div
        className={`mt-2 text-2xl font-bold tracking-tight ${VALUE_TONE_MAP[tone]}`}
      >
        {value}
      </div>
      {subtitle && (
        <div className="mt-1 text-xs text-slate-600">{subtitle}</div>
      )}
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="block focus:outline-none focus:ring-2 focus:ring-emerald-500 rounded-xl"
      >
        {card}
      </Link>
    );
  }

  return card;
}

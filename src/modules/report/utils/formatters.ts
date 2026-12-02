const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function formatBdt(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Not available';
  }
  return `৳${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatDateLong(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Not available';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, y, m, d] = match;
  const monthName = MONTH_NAMES[Number(m) - 1];
  if (!monthName) return isoDate;
  return `${monthName} ${Number(d)}, ${y}`;
}

export function formatDateWithWeekday(
  isoDate: string | null | undefined,
): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  const weekday = WEEKDAY_NAMES[dt.getUTCDay()];
  return `${weekday}, ${formatDateLong(isoDate)}`;
}

export function formatMonthYear(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Not available';
  const match = isoDate.match(/^(\d{4})-(\d{2})/);
  if (!match) return isoDate;
  const [, y, m] = match;
  const monthName = MONTH_NAMES[Number(m) - 1];
  return monthName ? `${monthName} ${y}` : isoDate;
}

export function formatTimestamp(
  isoTimestamp: string | null | undefined,
): string {
  if (!isoTimestamp) return 'Not available';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(dt);
}

function localTodayIso(): string {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  const base = match ? isoDate.trim() : localTodayIso();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  if (Number.isNaN(dt.getTime())) {
    return localTodayIso();
  }
  return dt.toISOString().slice(0, 10);
}

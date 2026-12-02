const MS_PER_DAY = 86_400_000;
const EXCEL_UNIX_EPOCH_SERIAL_OFFSET = 25569; // 1970-01-01 in Excel 1900 date system (includes 1900-02-29 bug)
const MAX_EXCEL_SERIAL = 2958465; // 9999-12-31

export type DateParseResult =
  | { ok: true; value: string }
  | { ok: false; message: string };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad4(n: number): string {
  return String(n).padStart(4, '0');
}

/**
 * Returns true if the given year is a Gregorian leap year.
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the last calendar day (28..31) for the given year and 1-based month (1..12).
 */
export function lastDayOfMonth(year: number, month: number): number {
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeapYear(year) ? 29 : 28;
    default:
      throw new RangeError(`Invalid month: ${month}. Expected integer 1..12.`);
  }
}

/**
 * Parses a strict 'YYYY-MM-DD' string into numeric components, or returns null if invalid.
 */
export function parseDateParts(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1900 || year > 9999 || month < 1 || month > 12) {
    return null;
  }
  const maxDay = lastDayOfMonth(year, month);
  if (day < 1 || day > maxDay) {
    return null;
  }
  return { year, month, day };
}

/**
 * Validates whether a string is a real calendar date in 'YYYY-MM-DD' format.
 */
export function isValidDateString(value: string): boolean {
  return parseDateParts(value) !== null;
}

/**
 * Returns the local calendar date as 'YYYY-MM-DD' without UTC shift.
 */
export function todayString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Compares two 'YYYY-MM-DD' date strings. Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
export function compareDates(a: string, b: string): number {
  const pa = parseDateParts(a);
  const pb = parseDateParts(b);
  if (!pa || !pb) {
    throw new Error(`Cannot compare invalid date strings: "${a}", "${b}"`);
  }
  if (pa.year !== pb.year) return pa.year < pb.year ? -1 : 1;
  if (pa.month !== pb.month) return pa.month < pb.month ? -1 : 1;
  if (pa.day !== pb.day) return pa.day < pb.day ? -1 : 1;
  return 0;
}

/**
 * Returns the signed number of whole calendar days from date `a` to date `b` (b - a).
 */
export function daysBetween(a: string, b: string): number {
  const pa = parseDateParts(a);
  const pb = parseDateParts(b);
  if (!pa || !pb) {
    throw new Error(`Cannot compute daysBetween for invalid dates: "${a}", "${b}"`);
  }
  const utcA = Date.UTC(pa.year, pa.month - 1, pa.day);
  const utcB = Date.UTC(pb.year, pb.month - 1, pb.day);
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

/**
 * Adds a signed integer number of calendar days to a 'YYYY-MM-DD' string.
 */
export function addDays(dateStr: string, days: number): string {
  const parts = parseDateParts(dateStr);
  if (!parts) {
    throw new Error(`Invalid date string: "${dateStr}"`);
  }
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return formatUtcDate(shifted);
}

/**
 * Formats a UTC-midnight Date (such as produced by read-excel-file) into 'YYYY-MM-DD'.
 */
export function formatUtcDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Converts an Excel serial number (1900 date system) into 'YYYY-MM-DD' using UTC calendar arithmetic.
 */
export function excelSerialToDateString(serial: number): DateParseResult {
  if (!Number.isFinite(serial) || serial < 1 || serial > MAX_EXCEL_SERIAL) {
    return { ok: false, message: 'Excel date serial number is out of valid range.' };
  }
  const wholeDays = Math.floor(serial);
  // Excel erroneously treats 1900 as a leap year; serial 60 is the non-existent 1900-02-29.
  // For serials < 60, offset is 1 day less than 25569.
  const daysSinceUnixEpoch =
    wholeDays < 60
      ? wholeDays - (EXCEL_UNIX_EPOCH_SERIAL_OFFSET - 1)
      : wholeDays - EXCEL_UNIX_EPOCH_SERIAL_OFFSET;
  const utcDate = new Date(daysSinceUnixEpoch * MS_PER_DAY);
  const formatted = formatUtcDate(utcDate);
  if (!isValidDateString(formatted)) {
    return { ok: false, message: 'Excel serial number did not produce a valid date.' };
  }
  return { ok: true, value: formatted };
}

/**
 * Returns true if the batch expiryDate is strictly before today.
 * expiryDate === today is NOT expired.
 */
export function isExpired(expiryDate: string, today: string): boolean {
  return compareDates(expiryDate, today) < 0;
}

/**
 * Parses an expiry date from 'MM/YYYY', 'M/YYYY', 'YYYY-MM', 'YYYY-MM-DD', Date, or Excel serial number.
 * Rejects ambiguous 'DD/MM/YYYY' strings.
 */
export function parseExpiryInput(input: string | number | Date): DateParseResult {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return { ok: false, message: 'Invalid Excel date value.' };
    }
    const formatted = formatUtcDate(input);
    if (!isValidDateString(formatted)) {
      return { ok: false, message: 'Excel date is outside supported year range (1900-9999).' };
    }
    return { ok: true, value: formatted };
  }

  if (typeof input === 'number') {
    return excelSerialToDateString(input);
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Expiry date is required.' };
  }

  // Reject ambiguous DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY, etc.
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(trimmed)) {
    return {
      ok: false,
      message:
        'Ambiguous date format (DD/MM/YYYY is not accepted). Use MM/YYYY, YYYY-MM, or YYYY-MM-DD.',
    };
  }

  // 'M/YYYY' or 'MM/YYYY' -> last day of that month
  const slashMonthYear = /^(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashMonthYear) {
    const month = Number(slashMonthYear[1]);
    const year = Number(slashMonthYear[2]);
    if (year < 1900 || year > 9999 || month < 1 || month > 12) {
      return {
        ok: false,
        message: `Invalid expiry month/year "${trimmed}". Month must be 01-12 and year 1900-9999.`,
      };
    }
    const day = lastDayOfMonth(year, month);
    return { ok: true, value: `${pad4(year)}-${pad2(month)}-${pad2(day)}` };
  }

  // 'YYYY-MM' -> last day of that month
  const isoMonthYear = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (isoMonthYear) {
    const year = Number(isoMonthYear[1]);
    const month = Number(isoMonthYear[2]);
    if (year < 1900 || year > 9999 || month < 1 || month > 12) {
      return {
        ok: false,
        message: `Invalid expiry month/year "${trimmed}". Month must be 01-12 and year 1900-9999.`,
      };
    }
    const day = lastDayOfMonth(year, month);
    return { ok: true, value: `${pad4(year)}-${pad2(month)}-${pad2(day)}` };
  }

  // 'YYYY-MM-DD' -> exact calendar date
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (!isValidDateString(trimmed)) {
      return {
        ok: false,
        message: `Invalid calendar date "${trimmed}".`,
      };
    }
    return { ok: true, value: trimmed };
  }

  return {
    ok: false,
    message: `Invalid expiry date "${trimmed}". Accepted formats: MM/YYYY, YYYY-MM, or YYYY-MM-DD.`,
  };
}

/**
 * Parses a sale date for FR7 history import. Only 'YYYY-MM-DD' strings or Excel Date/serial are accepted.
 */
export function parseSaleDateInput(input: string | number | Date): DateParseResult {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return { ok: false, message: 'Invalid Excel date value.' };
    }
    const formatted = formatUtcDate(input);
    if (!isValidDateString(formatted)) {
      return { ok: false, message: 'Excel date is outside supported year range (1900-9999).' };
    }
    return { ok: true, value: formatted };
  }

  if (typeof input === 'number') {
    return excelSerialToDateString(input);
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: 'Sale date is required.' };
  }

  if (!isValidDateString(trimmed)) {
    return {
      ok: false,
      message: `Invalid sale date "${trimmed}". Use YYYY-MM-DD format.`,
    };
  }
  return { ok: true, value: trimmed };
}

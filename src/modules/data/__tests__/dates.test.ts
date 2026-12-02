import { describe, expect, it } from 'vitest';
import {
  addDays,
  compareDates,
  daysBetween,
  isExpired,
  isValidDateString,
  lastDayOfMonth,
  parseExpiryInput,
  parseSaleDateInput,
  todayString,
} from '../utils/dates';

describe('dates utilities', () => {
  it('handles leap years accurately in lastDayOfMonth', () => {
    expect(lastDayOfMonth(2028, 2)).toBe(29);
    expect(lastDayOfMonth(2027, 2)).toBe(28);
    expect(lastDayOfMonth(2000, 2)).toBe(29);
    expect(lastDayOfMonth(2100, 2)).toBe(28);
    expect(lastDayOfMonth(2027, 3)).toBe(31);
    expect(lastDayOfMonth(2027, 4)).toBe(30);
  });

  it('validates YYYY-MM-DD calendar strings strictly', () => {
    expect(isValidDateString('2027-03-31')).toBe(true);
    expect(isValidDateString('2028-02-29')).toBe(true);
    expect(isValidDateString('2027-02-29')).toBe(false);
    expect(isValidDateString('2027-13-01')).toBe(false);
    expect(isValidDateString('2027-04-31')).toBe(false);
    expect(isValidDateString('03/2027')).toBe(false);
  });

  it('parses MM/YYYY, M/YYYY, YYYY-MM, and YYYY-MM-DD expiry formats', () => {
    expect(parseExpiryInput('03/2027')).toEqual({ ok: true, value: '2027-03-31' });
    expect(parseExpiryInput('3/2027')).toEqual({ ok: true, value: '2027-03-31' });
    expect(parseExpiryInput('02/2028')).toEqual({ ok: true, value: '2028-02-29' });
    expect(parseExpiryInput('02/2027')).toEqual({ ok: true, value: '2027-02-28' });
    expect(parseExpiryInput('2027-03')).toEqual({ ok: true, value: '2027-03-31' });
    expect(parseExpiryInput('2028-02')).toEqual({ ok: true, value: '2028-02-29' });
    expect(parseExpiryInput('2027-03-15')).toEqual({ ok: true, value: '2027-03-15' });
  });

  it('rejects ambiguous DD/MM/YYYY and invalid expiry dates', () => {
    const ambiguous = parseExpiryInput('15/03/2027');
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) {
      expect(ambiguous.message).toContain('DD/MM/YYYY');
    }
    expect(parseExpiryInput('03/04/2027').ok).toBe(false);
    expect(parseExpiryInput('2027-02-29').ok).toBe(false);
    expect(parseExpiryInput('13/2027').ok).toBe(false);
    expect(parseExpiryInput('').ok).toBe(false);
  });

  it('computes daysBetween, addDays, compareDates, and isExpired without UTC shift', () => {
    expect(daysBetween('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysBetween('2026-11-28', '2026-12-02')).toBe(4);
    expect(daysBetween('2026-12-02', '2026-11-28')).toBe(-4);
    expect(addDays('2026-12-02', -29)).toBe('2026-11-03');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(compareDates('2026-12-01', '2026-12-02')).toBe(-1);
    expect(compareDates('2026-12-02', '2026-12-02')).toBe(0);
    expect(compareDates('2026-12-03', '2026-12-02')).toBe(1);

    // expiryDate === today is NOT expired
    expect(isExpired('2026-12-02', '2026-12-02')).toBe(false);
    expect(isExpired('2026-12-01', '2026-12-02')).toBe(true);
    expect(isExpired('2026-12-03', '2026-12-02')).toBe(false);
  });

  it('formats local calendar date in todayString and parses UTC Excel Date cells', () => {
    const localMidnight = new Date(2026, 11, 2, 0, 15, 0);
    expect(todayString(localMidnight)).toBe('2026-12-02');

    const utcDateCell = new Date(Date.UTC(2027, 2, 31));
    expect(parseExpiryInput(utcDateCell)).toEqual({ ok: true, value: '2027-03-31' });
    expect(parseSaleDateInput(utcDateCell)).toEqual({ ok: true, value: '2027-03-31' });
    // Excel serial 46477 = 2027-03-31
    expect(parseExpiryInput(46477)).toEqual({ ok: true, value: '2027-03-31' });
  });
});

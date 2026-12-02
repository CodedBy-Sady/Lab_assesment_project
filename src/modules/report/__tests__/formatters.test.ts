import { describe, expect, it } from 'vitest';
import { addDaysToIsoDate } from '../utils/formatters';

describe('report formatters', () => {
  it('adds days to valid ISO dates and does not throw on empty currentDate', () => {
    expect(addDaysToIsoDate('2026-12-02', 3)).toBe('2026-12-05');
    expect(() => addDaysToIsoDate('', 1)).not.toThrow();
    expect(addDaysToIsoDate('', 1)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

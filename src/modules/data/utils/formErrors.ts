import type { ValidationError } from '../../../shared/types/types';

export function mapFieldErrors(
  errors: readonly ValidationError[],
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const err of errors) {
    if (map[err.field] === undefined) {
      map[err.field] = err.message;
    }
  }
  return map;
}

import type { Product, Result } from '../../../shared/types/types';
import { mutateState, type ServiceDeps } from './storage';
import {
  validateDiscountRuleInput,
  type DiscountRuleInput,
} from './validation';

export function updateDiscountRule(
  productId: string,
  input: DiscountRuleInput,
  deps?: Partial<ServiceDeps>,
): Result<Product> {
  return mutateState(deps, (current) => {
    const existing = current.products.find((p) => p.id === productId);
    if (!existing) {
      return {
        ok: false,
        errors: [{ field: 'productId', message: 'Product not found.' }],
      };
    }

    const validated = validateDiscountRuleInput(input);
    if (!validated.ok) {
      return validated;
    }

    const updated: Product = {
      ...existing,
      discountAllowed: validated.value.discountAllowed,
      maxDiscountPercent: validated.value.maxDiscountPercent,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          products: current.products.map((p) => (p.id === productId ? updated : p)),
        },
        output: updated,
      },
    };
  });
}

import type { Result, Supplier } from '../../../shared/types/types';
import { loadState, mutateState, resolveDeps, type ServiceDeps } from './storage';
import { validateSupplierInput, type SupplierInput } from './validation';

export function getSuppliers(deps?: Partial<ServiceDeps>): Supplier[] {
  const { storage } = resolveDeps(deps);
  return loadState(storage).data.suppliers;
}

export function addSupplier(
  input: SupplierInput,
  deps?: Partial<ServiceDeps>,
): Result<Supplier> {
  return mutateState(deps, (current, generateId) => {
    const validated = validateSupplierInput(input, current.suppliers);
    if (!validated.ok) {
      return validated;
    }

    const created: Supplier = {
      id: generateId(),
      name: validated.value.name,
      returnAccepted: validated.value.returnAccepted,
      returnCutoffDays: validated.value.returnCutoffDays,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          suppliers: [...current.suppliers, created],
        },
        output: created,
      },
    };
  });
}

export function editSupplier(
  supplierId: string,
  input: SupplierInput,
  deps?: Partial<ServiceDeps>,
): Result<Supplier> {
  return mutateState(deps, (current) => {
    const existing = current.suppliers.find((s) => s.id === supplierId);
    if (!existing) {
      return {
        ok: false,
        errors: [{ field: 'supplierId', message: 'Supplier not found.' }],
      };
    }

    const validated = validateSupplierInput(input, current.suppliers, supplierId);
    if (!validated.ok) {
      return validated;
    }

    const updated: Supplier = {
      ...existing,
      name: validated.value.name,
      returnAccepted: validated.value.returnAccepted,
      returnCutoffDays: validated.value.returnCutoffDays,
    };

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          suppliers: current.suppliers.map((s) => (s.id === supplierId ? updated : s)),
        },
        output: updated,
      },
    };
  });
}

export function deleteSupplier(
  supplierId: string,
  deps?: Partial<ServiceDeps>,
): Result<void> {
  return mutateState(deps, (current) => {
    const existing = current.suppliers.find((s) => s.id === supplierId);
    if (!existing) {
      return {
        ok: false,
        errors: [{ field: 'supplierId', message: 'Supplier not found.' }],
      };
    }

    const inUseCount = current.products.filter(
      (p) => p.supplierId === supplierId,
    ).length;
    if (inUseCount > 0) {
      return {
        ok: false,
        errors: [
          {
            field: 'supplierId',
            message: `Cannot delete "${existing.name}" because ${inUseCount} product(s) still reference it.`,
          },
        ],
      };
    }

    return {
      ok: true,
      value: {
        nextState: {
          ...current,
          suppliers: current.suppliers.filter((s) => s.id !== supplierId),
        },
        output: undefined,
      },
    };
  });
}

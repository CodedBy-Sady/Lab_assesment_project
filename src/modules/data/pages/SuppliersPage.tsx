import { useState, type FormEvent } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import type { Supplier } from '../../../shared/types/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CorruptStorageBanner } from '../components/CorruptStorageBanner';
import { FieldError } from '../components/FieldError';
import { Modal } from '../components/Modal';
import { getProducts } from '../services/registerService';
import { dismissCorruptWarning, loadState } from '../services/storage';
import {
  addSupplier,
  deleteSupplier,
  editSupplier,
  getSuppliers,
} from '../services/suppliersService';
import { mapFieldErrors } from '../utils/formErrors';

interface SupplierFormState {
  name: string;
  returnAccepted: boolean;
  returnCutoffDays: string;
}

const EMPTY_FORM: SupplierFormState = {
  name: '',
  returnAccepted: true,
  returnCutoffDays: '90',
};

export function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => getSuppliers());
  const [productsCountBySupplier, setProductsCountBySupplier] = useState<
    Record<string, number>
  >(() => computeProductCounts());
  const [corruptWarning, setCorruptWarning] = useState<boolean>(
    () => loadState().corruptWarning,
  );
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState(false);

  function computeProductCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const p of getProducts()) {
      counts[p.supplierId] = (counts[p.supplierId] ?? 0) + 1;
    }
    return counts;
  }

  function refresh() {
    setSuppliers(getSuppliers());
    setProductsCountBySupplier(computeProductCounts());
  }

  function openAddModal() {
    setEditingSupplier(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setPageError(null);
    setModalOpen(true);
  }

  function openEditModal(supplier: Supplier) {
    setEditingSupplier(supplier);
    setForm({
      name: supplier.name,
      returnAccepted: supplier.returnAccepted,
      returnCutoffDays:
        supplier.returnCutoffDays !== null ? String(supplier.returnCutoffDays) : '',
    });
    setFieldErrors({});
    setPageError(null);
    setModalOpen(true);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setFieldErrors({});

    const parsedCutoff = form.returnAccepted
      ? form.returnCutoffDays.trim() === ''
        ? null
        : Number(form.returnCutoffDays.trim())
      : null;

    const input = {
      name: form.name,
      returnAccepted: form.returnAccepted,
      returnCutoffDays: parsedCutoff,
    };

    const result = editingSupplier
      ? editSupplier(editingSupplier.id, input)
      : addSupplier(input);

    setSaving(false);

    if (!result.ok) {
      setFieldErrors(mapFieldErrors(result.errors));
      return;
    }

    setModalOpen(false);
    setBannerMessage(
      editingSupplier
        ? `Updated supplier "${result.value.name}".`
        : `Added supplier "${result.value.name}".`,
    );
    refresh();
  }

  function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setPageError(null);

    const result = deleteSupplier(deleteTarget.id);
    setDeleting(false);

    if (!result.ok) {
      setDeleteTarget(null);
      setPageError(result.errors.map((e) => e.message).join(' '));
      return;
    }

    const removedName = deleteTarget.name;
    setDeleteTarget(null);
    setBannerMessage(`Deleted supplier "${removedName}".`);
    refresh();
  }

  return (
    <section>
      <PageHeader title="Suppliers" />

      <CorruptStorageBanner
        visible={corruptWarning}
        onDismiss={() => {
          dismissCorruptWarning();
          setCorruptWarning(false);
        }}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Manage suppliers and their return cutoff rules (days before expiry).
        </p>
        <button
          type="button"
          onClick={openAddModal}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Add supplier
        </button>
      </div>

      {bannerMessage && (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {bannerMessage}
        </div>
      )}

      {pageError && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {pageError}
        </div>
      )}

      {suppliers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">No suppliers added yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Add your suppliers (for example ACI, Square, or Beximco) before adding
            products or importing the register.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Returns Accepted</th>
                <th className="px-4 py-3">Return Cutoff</th>
                <th className="px-4 py-3">Products</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.map((supplier) => {
                const count = productsCountBySupplier[supplier.id] ?? 0;
                return (
                  <tr key={supplier.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {supplier.name}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          supplier.returnAccepted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {supplier.returnAccepted ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {supplier.returnAccepted && supplier.returnCutoffDays !== null
                        ? `${supplier.returnCutoffDays} days before expiry`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{count}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(supplier)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(supplier)}
                          className="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        disableClose={saving}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {fieldErrors.storage && <FieldError message={fieldErrors.storage} />}

          <div>
            <label
              htmlFor="supplier-name"
              className="block text-sm font-medium text-slate-700"
            >
              Supplier name
            </label>
            <input
              id="supplier-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              placeholder="e.g. ACI"
            />
            <FieldError message={fieldErrors.name} />
          </div>

          <div className="flex items-center gap-2">
            <input
              id="supplier-return-accepted"
              type="checkbox"
              checked={form.returnAccepted}
              onChange={(e) =>
                setForm({
                  ...form,
                  returnAccepted: e.target.checked,
                  returnCutoffDays: e.target.checked ? form.returnCutoffDays : '',
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <label
              htmlFor="supplier-return-accepted"
              className="text-sm font-medium text-slate-700"
            >
              Supplier accepts near-expiry returns
            </label>
          </div>

          <div>
            <label
              htmlFor="supplier-cutoff"
              className="block text-sm font-medium text-slate-700"
            >
              Return cutoff (days before expiry, 0–730)
            </label>
            <input
              id="supplier-cutoff"
              type="number"
              min={0}
              max={730}
              step={1}
              disabled={!form.returnAccepted}
              value={form.returnAccepted ? form.returnCutoffDays : ''}
              onChange={(e) =>
                setForm({ ...form, returnCutoffDays: e.target.value })
              }
              placeholder={form.returnAccepted ? 'e.g. 90' : 'Not applicable'}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
            <FieldError message={fieldErrors.returnCutoffDays} />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={saving}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Supplier"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

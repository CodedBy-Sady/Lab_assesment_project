import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../../shared/components/PageHeader';
import type { Product, StoredBatch, Supplier } from '../../../shared/types/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CorruptStorageBanner } from '../components/CorruptStorageBanner';
import { FieldError } from '../components/FieldError';
import { Modal } from '../components/Modal';
import { RegisterImportModal } from '../components/RegisterImportModal';
import {
  addBatch,
  addProduct,
  editBatch,
  editProduct,
  getBatches,
  getProducts,
  receiveStock,
  recordSale,
  returnToSupplier,
} from '../services/registerService';
import { dismissCorruptWarning, loadState } from '../services/storage';
import { getSuppliers } from '../services/suppliersService';
import { compareDates, isExpired, todayString } from '../utils/dates';
import { mapFieldErrors } from '../utils/formErrors';
import { normalizeText } from '../utils/text';

type ActiveModal =
  | { kind: 'none' }
  | { kind: 'addProduct' }
  | { kind: 'editProduct'; product: Product }
  | { kind: 'addBatch'; product: Product }
  | { kind: 'editBatch'; product: Product; batch: StoredBatch }
  | { kind: 'receiveStock'; product: Product }
  | { kind: 'recordSale'; product: Product }
  | { kind: 'returnBatch'; product: Product; batch: StoredBatch }
  | { kind: 'import' };

export function RegisterPage() {
  const today = todayString();
  const [products, setProducts] = useState<Product[]>(() => getProducts());
  const [suppliers] = useState<Supplier[]>(() => getSuppliers());
  const [batches, setBatches] = useState<StoredBatch[]>(() => getBatches());
  const [corruptWarning, setCorruptWarning] = useState<boolean>(
    () => loadState().corruptWarning,
  );

  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [modal, setModal] = useState<ActiveModal>({ kind: 'none' });
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Product form state
  const [prodName, setProdName] = useState('');
  const [prodStrength, setProdStrength] = useState('');
  const [prodUnit, setProdUnit] = useState('');
  const [prodSupplierId, setProdSupplierId] = useState('');
  const [prodCostPrice, setProdCostPrice] = useState('');

  // Batch / stock action form state
  const [qtyInput, setQtyInput] = useState('');
  const [expiryInput, setExpiryInput] = useState('');
  const [dateInput, setDateInput] = useState(today);
  const [noteInput, setNoteInput] = useState('');

  // Confirmation state for irreversible actions (sale, return)
  const [pendingAction, setPendingAction] = useState<'sale' | 'return' | null>(
    null,
  );

  const supplierById = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s])),
    [suppliers],
  );

  const batchesByProduct = useMemo(() => {
    const map = new Map<string, StoredBatch[]>();
    for (const b of batches) {
      const list = map.get(b.productId) ?? [];
      list.push(b);
      map.set(b.productId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => compareDates(a.expiryDate, b.expiryDate));
    }
    return map;
  }, [batches]);

  const filteredProducts = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return products;
    return products.filter((p) => {
      const supName = supplierById.get(p.supplierId)?.name ?? '';
      return (
        p.name.toLowerCase().includes(q) ||
        (p.strength ?? '').toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q) ||
        supName.toLowerCase().includes(q)
      );
    });
  }, [products, search, supplierById]);

  function refresh() {
    setProducts(getProducts());
    setBatches(getBatches());
  }

  function toggleExpand(productId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  function closeModal() {
    if (saving) return;
    setModal({ kind: 'none' });
    setFieldErrors({});
    setPendingAction(null);
  }

  function openAddProduct() {
    setProdName('');
    setProdStrength('');
    setProdUnit('strips');
    setProdSupplierId(suppliers[0]?.id ?? '');
    setProdCostPrice('');
    setFieldErrors({});
    setModal({ kind: 'addProduct' });
  }

  function openEditProduct(product: Product) {
    setProdName(product.name);
    setProdStrength(product.strength ?? '');
    setProdUnit(product.unit);
    setProdSupplierId(product.supplierId);
    setProdCostPrice(product.costPrice !== null ? String(product.costPrice) : '');
    setFieldErrors({});
    setModal({ kind: 'editProduct', product });
  }

  function openAddBatch(product: Product) {
    setQtyInput('');
    setExpiryInput('');
    setFieldErrors({});
    setModal({ kind: 'addBatch', product });
  }

  function openEditBatch(product: Product, batch: StoredBatch) {
    setExpiryInput(batch.expiryDate);
    setFieldErrors({});
    setModal({ kind: 'editBatch', product, batch });
  }

  function openReceiveStock(product: Product) {
    setQtyInput('');
    setExpiryInput('');
    setDateInput(today);
    setNoteInput('');
    setFieldErrors({});
    setModal({ kind: 'receiveStock', product });
  }

  function openRecordSale(product: Product) {
    setQtyInput('');
    setDateInput(today);
    setNoteInput('');
    setFieldErrors({});
    setModal({ kind: 'recordSale', product });
  }

  function openReturnBatch(product: Product, batch: StoredBatch) {
    setQtyInput('');
    setDateInput(today);
    setNoteInput('');
    setFieldErrors({});
    setModal({ kind: 'returnBatch', product, batch });
  }

  function handleProductSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFieldErrors({});

    const payload = {
      name: prodName,
      strength: prodStrength,
      unit: prodUnit,
      supplierId: prodSupplierId,
      costPrice: prodCostPrice,
    };

    const res =
      modal.kind === 'editProduct'
        ? editProduct(modal.product.id, payload)
        : addProduct(payload, today);

    setSaving(false);

    if (!res.ok) {
      setFieldErrors(mapFieldErrors(res.errors));
      return;
    }

    setBannerMessage(
      modal.kind === 'editProduct'
        ? `Updated product "${res.value.name}".`
        : `Added product "${res.value.name}".`,
    );
    setModal({ kind: 'none' });
    refresh();
  }

  function handleBatchSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFieldErrors({});

    if (modal.kind === 'addBatch') {
      setSaving(true);
      const qty = qtyInput.trim() === '' ? Number.NaN : Number(qtyInput.trim());
      const res = addBatch(
        { productId: modal.product.id, quantity: qty, expiry: expiryInput },
        today,
      );
      setSaving(false);
      if (!res.ok) {
        setFieldErrors(mapFieldErrors(res.errors));
        return;
      }
      setExpandedIds((prev) => new Set(prev).add(modal.product.id));
      setBannerMessage(
        `Added batch (${res.value.quantity} ${modal.product.unit}, exp ${res.value.expiryDate}) for "${modal.product.name}".`,
      );
      setModal({ kind: 'none' });
      refresh();
      return;
    }

    if (modal.kind === 'editBatch') {
      setSaving(true);
      const res = editBatch(modal.batch.id, expiryInput, today);
      setSaving(false);
      if (!res.ok) {
        setFieldErrors(mapFieldErrors(res.errors));
        return;
      }
      setBannerMessage(
        `Updated batch expiry to ${res.value.expiryDate} for "${modal.product.name}".`,
      );
      setModal({ kind: 'none' });
      refresh();
      return;
    }

    if (modal.kind === 'receiveStock') {
      setSaving(true);
      const qty = qtyInput.trim() === '' ? Number.NaN : Number(qtyInput.trim());
      const res = receiveStock(
        {
          productId: modal.product.id,
          expiry: expiryInput,
          quantity: qty,
          date: dateInput,
          note: noteInput,
        },
        today,
      );
      setSaving(false);
      if (!res.ok) {
        setFieldErrors(mapFieldErrors(res.errors));
        return;
      }
      setExpandedIds((prev) => new Set(prev).add(modal.product.id));
      setBannerMessage(
        res.value.merged
          ? `Added ${qty} ${modal.product.unit} to existing batch exp ${res.value.batch.expiryDate} (total: ${res.value.batch.quantity}).`
          : `Received new batch of ${qty} ${modal.product.unit} (exp ${res.value.batch.expiryDate}).`,
      );
      setModal({ kind: 'none' });
      refresh();
      return;
    }

    if (modal.kind === 'recordSale') {
      setPendingAction('sale');
      return;
    }

    if (modal.kind === 'returnBatch') {
      setPendingAction('return');
    }
  }

  function executeConfirmedAction() {
    if (saving) return;
    const qty = qtyInput.trim() === '' ? Number.NaN : Number(qtyInput.trim());

    if (pendingAction === 'sale' && modal.kind === 'recordSale') {
      setSaving(true);
      setPendingAction(null);
      const res = recordSale(
        {
          productId: modal.product.id,
          quantity: qty,
          date: dateInput,
          note: noteInput,
        },
        today,
      );
      setSaving(false);
      if (!res.ok) {
        setFieldErrors(mapFieldErrors(res.errors));
        return;
      }
      setBannerMessage(
        `Recorded sale of ${res.value.sale.quantity} ${modal.product.unit} for "${modal.product.name}" (FEFO).`,
      );
      setModal({ kind: 'none' });
      refresh();
      return;
    }

    if (pendingAction === 'return' && modal.kind === 'returnBatch') {
      setSaving(true);
      setPendingAction(null);
      const res = returnToSupplier(
        {
          batchId: modal.batch.id,
          quantity: qty,
          date: dateInput,
          note: noteInput,
        },
        today,
      );
      setSaving(false);
      if (!res.ok) {
        setFieldErrors(mapFieldErrors(res.errors));
        return;
      }
      setBannerMessage(
        `Returned ${qty} ${modal.product.unit} of "${modal.product.name}" (exp ${modal.batch.expiryDate}) to supplier.`,
      );
      setModal({ kind: 'none' });
      refresh();
    }
  }

  return (
    <section>
      <PageHeader title="Register" />

      <CorruptStorageBanner
        visible={corruptWarning}
        onDismiss={() => {
          dismissCorruptWarning();
          setCorruptWarning(false);
        }}
      />

      {suppliers.length === 0 && (
        <div className="mb-4 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          You have no suppliers yet.{' '}
          <Link to="/suppliers" className="font-medium text-slate-900 underline">
            Add suppliers first
          </Link>{' '}
          before creating products or importing a register file.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-72">
          <label htmlFor="register-search" className="sr-only">
            Search products
          </label>
          <input
            id="register-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, strength, supplier..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setModal({ kind: 'import' })}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Import CSV / Excel
          </button>
          <button
            type="button"
            onClick={openAddProduct}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Add product
          </button>
        </div>
      </div>

      {bannerMessage && (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {bannerMessage}
        </div>
      )}

      {products.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">No products in register</p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Add product&rdquo; or &ldquo;Import CSV / Excel&rdquo; to add
            your pharmacy stock.
          </p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          No products match &ldquo;{search}&rdquo;.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="w-10 px-3 py-3">
                  <span className="sr-only">Expand</span>
                </th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Cost</th>
                <th className="px-4 py-3 text-right">Total Stock</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map((product) => {
                const productBatches = batchesByProduct.get(product.id) ?? [];
                const totalStock = productBatches.reduce(
                  (sum, b) => sum + b.quantity,
                  0,
                );
                const sellableStock = productBatches
                  .filter((b) => !isExpired(b.expiryDate, today))
                  .reduce((sum, b) => sum + b.quantity, 0);
                const expiredStock = totalStock - sellableStock;
                const isExpanded = expandedIds.has(product.id);
                const supName =
                  supplierById.get(product.supplierId)?.name ?? 'Unknown';

                return (
                  <Fragment key={product.id}>
                    <tr className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleExpand(product.id)}
                          aria-expanded={isExpanded}
                          aria-label={`Toggle batches for ${product.name}`}
                          className="rounded border border-slate-200 px-1.5 py-0.5 text-xs font-mono text-slate-600 hover:bg-slate-100"
                        >
                          {isExpanded ? '−' : '+'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {product.name}
                          {product.strength ? (
                            <span className="ml-1.5 text-xs font-normal text-slate-500">
                              {product.strength}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500">
                          {productBatches.length} batch(es)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{supName}</td>
                      <td className="px-4 py-3 text-slate-700">{product.unit}</td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {product.costPrice !== null
                          ? product.costPrice.toFixed(2)
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-semibold text-slate-900">
                          {totalStock} {product.unit}
                        </div>
                        {expiredStock > 0 && (
                          <div className="text-xs text-red-600">
                            {expiredStock} expired
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProduct(product)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openAddBatch(product)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Add batch
                          </button>
                          <button
                            type="button"
                            onClick={() => openReceiveStock(product)}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                          >
                            Receive stock
                          </button>
                          <button
                            type="button"
                            onClick={() => openRecordSale(product)}
                            disabled={sellableStock <= 0}
                            className="rounded border border-slate-900 bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            Record sale
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={7} className="px-8 py-3">
                          {productBatches.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No batches yet for this product. Use &ldquo;Add batch&rdquo; or
                              &ldquo;Receive stock&rdquo;.
                            </p>
                          ) : (
                            <table className="min-w-full divide-y divide-slate-200 rounded border border-slate-200 bg-white text-xs">
                              <thead className="bg-slate-50 text-slate-600">
                                <tr>
                                  <th className="px-3 py-2 text-left font-medium">
                                    Expiry Date
                                  </th>
                                  <th className="px-3 py-2 text-right font-medium">
                                    Quantity
                                  </th>
                                  <th className="px-3 py-2 text-left font-medium">
                                    Status
                                  </th>
                                  <th className="px-3 py-2 text-right font-medium">
                                    Batch Actions
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {productBatches.map((batch) => {
                                  const expired = isExpired(batch.expiryDate, today);
                                  return (
                                    <tr key={batch.id}>
                                      <td className="px-3 py-2 font-mono text-slate-800">
                                        {batch.expiryDate}
                                      </td>
                                      <td className="px-3 py-2 text-right font-medium text-slate-900">
                                        {batch.quantity} {product.unit}
                                      </td>
                                      <td className="px-3 py-2">
                                        {expired ? (
                                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800">
                                            Expired
                                          </span>
                                        ) : batch.quantity === 0 ? (
                                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                            Empty
                                          </span>
                                        ) : (
                                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                            Active
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        <div className="inline-flex gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openEditBatch(product, batch)
                                            }
                                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                          >
                                            Edit expiry
                                          </button>
                                          <button
                                            type="button"
                                            disabled={batch.quantity <= 0}
                                            onClick={() =>
                                              openReturnBatch(product, batch)
                                            }
                                            className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                                          >
                                            Return to supplier
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={modal.kind === 'addProduct' || modal.kind === 'editProduct'}
        title={modal.kind === 'editProduct' ? 'Edit Product' : 'Add Product'}
        onClose={closeModal}
        disableClose={saving}
      >
        <form onSubmit={handleProductSubmit} className="space-y-4" noValidate>
          {fieldErrors.storage && <FieldError message={fieldErrors.storage} />}

          <div>
            <label
              htmlFor="product-name"
              className="block text-sm font-medium text-slate-700"
            >
              Product name
            </label>
            <input
              id="product-name"
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="e.g. Napa Extra"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
            <FieldError message={fieldErrors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-strength"
                className="block text-sm font-medium text-slate-700"
              >
                Strength (optional)
              </label>
              <input
                id="product-strength"
                type="text"
                value={prodStrength}
                onChange={(e) => setProdStrength(e.target.value)}
                placeholder="e.g. 20mg, 100ml"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.strength} />
            </div>

            <div>
              <label
                htmlFor="product-unit"
                className="block text-sm font-medium text-slate-700"
              >
                Stock unit
              </label>
              <input
                id="product-unit"
                type="text"
                value={prodUnit}
                onChange={(e) => setProdUnit(e.target.value)}
                placeholder="e.g. strips, boxes, bottles"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.unit} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-supplier"
                className="block text-sm font-medium text-slate-700"
              >
                Supplier
              </label>
              <select
                id="product-supplier"
                value={prodSupplierId}
                onChange={(e) => setProdSupplierId(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              >
                <option value="">Select supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.supplierId} />
            </div>

            <div>
              <label
                htmlFor="product-cost"
                className="block text-sm font-medium text-slate-700"
              >
                Cost price (optional)
              </label>
              <input
                id="product-cost"
                type="number"
                min={0}
                step="0.01"
                value={prodCostPrice}
                onChange={(e) => setProdCostPrice(e.target.value)}
                placeholder="e.g. 45.50"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.costPrice} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={closeModal}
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
              {saving ? 'Saving...' : 'Save product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Batch / Stock Movement Modal */}
      <Modal
        open={
          modal.kind === 'addBatch' ||
          modal.kind === 'editBatch' ||
          modal.kind === 'receiveStock' ||
          modal.kind === 'recordSale' ||
          modal.kind === 'returnBatch'
        }
        title={
          modal.kind === 'addBatch'
            ? `Add Batch — ${modal.product.name}`
            : modal.kind === 'editBatch'
              ? `Edit Batch Expiry — ${modal.product.name}`
              : modal.kind === 'receiveStock'
                ? `Receive Stock — ${modal.product.name}`
                : modal.kind === 'recordSale'
                  ? `Record Sale (FEFO) — ${modal.product.name}`
                  : modal.kind === 'returnBatch'
                    ? `Return to Supplier — ${modal.product.name}`
                    : ''
        }
        onClose={closeModal}
        disableClose={saving}
      >
        <form onSubmit={handleBatchSubmit} className="space-y-4" noValidate>
          {fieldErrors.storage && <FieldError message={fieldErrors.storage} />}
          {fieldErrors.productId && <FieldError message={fieldErrors.productId} />}
          {fieldErrors.batchId && <FieldError message={fieldErrors.batchId} />}

          {modal.kind === 'returnBatch' && (
            <p className="rounded-md bg-slate-50 p-2.5 text-xs text-slate-700">
              Batch expiry: <strong className="font-mono">{modal.batch.expiryDate}</strong>{' '}
              · Current stock: <strong>{modal.batch.quantity}</strong>{' '}
              {modal.product.unit}
            </p>
          )}

          {modal.kind !== 'editBatch' && (
            <div>
              <label
                htmlFor="batch-qty"
                className="block text-sm font-medium text-slate-700"
              >
                Quantity (
                {modal.kind === 'addBatch' ||
                modal.kind === 'receiveStock' ||
                modal.kind === 'recordSale' ||
                modal.kind === 'returnBatch'
                  ? modal.product.unit
                  : 'units'}
                )
              </label>
              <input
                id="batch-qty"
                type="number"
                min={1}
                step={1}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                placeholder="Whole number > 0"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.quantity} />
            </div>
          )}

          {(modal.kind === 'addBatch' ||
            modal.kind === 'editBatch' ||
            modal.kind === 'receiveStock') && (
            <div>
              <label
                htmlFor="batch-expiry"
                className="block text-sm font-medium text-slate-700"
              >
                Expiry date (MM/YYYY, YYYY-MM, or YYYY-MM-DD)
              </label>
              <input
                id="batch-expiry"
                type="text"
                value={expiryInput}
                onChange={(e) => setExpiryInput(e.target.value)}
                placeholder="e.g. 03/2027 or 2027-03-31"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.expiryDate} />
            </div>
          )}

          {(modal.kind === 'receiveStock' ||
            modal.kind === 'recordSale' ||
            modal.kind === 'returnBatch') && (
            <>
              <div>
                <label
                  htmlFor="movement-date"
                  className="block text-sm font-medium text-slate-700"
                >
                  Date
                </label>
                <input
                  id="movement-date"
                  type="date"
                  max={today}
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
                <FieldError message={fieldErrors.date} />
              </div>

              <div>
                <label
                  htmlFor="movement-note"
                  className="block text-sm font-medium text-slate-700"
                >
                  Note (optional)
                </label>
                <input
                  id="movement-note"
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Optional reference or reason"
                  className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={closeModal}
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
              {saving ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction === 'sale'
            ? 'Confirm Stock Sale'
            : 'Confirm Return to Supplier'
        }
        message={
          pendingAction === 'sale' && modal.kind === 'recordSale'
            ? `Deduct ${qtyInput || 0} ${modal.product.unit} of "${modal.product.name}" using FEFO and log a sale on ${dateInput}?`
            : pendingAction === 'return' && modal.kind === 'returnBatch'
              ? `Return ${qtyInput || 0} ${modal.product.unit} of "${modal.product.name}" (exp ${modal.batch.expiryDate}) to supplier? This reduces batch stock.`
              : ''
        }
        confirmLabel={pendingAction === 'sale' ? 'Record sale' : 'Confirm return'}
        danger={pendingAction === 'return'}
        busy={saving}
        onConfirm={executeConfirmedAction}
        onCancel={() => setPendingAction(null)}
      />

      <RegisterImportModal
        open={modal.kind === 'import'}
        today={today}
        onClose={closeModal}
        onImported={(summary) => {
          setModal({ kind: 'none' });
          setBannerMessage(summary);
          refresh();
        }}
      />
    </section>
  );
}

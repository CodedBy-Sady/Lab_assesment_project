import { useMemo, useState, type FormEvent } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import type {
  Product,
  SaleRecord,
  StoredBatch,
  Supplier,
} from '../../../shared/types/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CorruptStorageBanner } from '../components/CorruptStorageBanner';
import { FieldError } from '../components/FieldError';
import { SalesImportModal } from '../components/SalesImportModal';
import {
  getBatches,
  getProducts,
  getSales,
  recordSale,
} from '../services/registerService';
import { dismissCorruptWarning, loadState } from '../services/storage';
import { getSuppliers } from '../services/suppliersService';
import { compareDates, isExpired, todayString } from '../utils/dates';
import { mapFieldErrors } from '../utils/formErrors';

export function SalesHistoryPage() {
  const today = todayString();
  const [products] = useState<Product[]>(() => getProducts());
  const [suppliers] = useState<Supplier[]>(() => getSuppliers());
  const [batches, setBatches] = useState<StoredBatch[]>(() => getBatches());
  const [sales, setSales] = useState<SaleRecord[]>(() => getSales());
  const [corruptWarning, setCorruptWarning] = useState<boolean>(
    () => loadState().corruptWarning,
  );

  // Record sale form
  const [productId, setProductId] = useState<string>(() => getProducts()[0]?.id ?? '');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Filters
  const [filterProductId, setFilterProductId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Import modal & status banner
  const [importOpen, setImportOpen] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const supplierNameById = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers],
  );

  const sellableByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of batches) {
      if (b.quantity > 0 && !isExpired(b.expiryDate, today)) {
        map.set(b.productId, (map.get(b.productId) ?? 0) + b.quantity);
      }
    }
    return map;
  }, [batches, today]);

  const filteredSales = useMemo(() => {
    return [...sales]
      .filter((s) => {
        if (filterProductId && s.productId !== filterProductId) return false;
        if (fromDate && compareDates(s.date, fromDate) < 0) return false;
        if (toDate && compareDates(s.date, toDate) > 0) return false;
        return true;
      })
      .sort((a, b) => compareDates(b.date, a.date));
  }, [sales, filterProductId, fromDate, toDate]);

  const totalFilteredQty = useMemo(
    () => filteredSales.reduce((sum, s) => sum + s.quantity, 0),
    [filteredSales],
  );

  function refresh() {
    setBatches(getBatches());
    setSales(getSales());
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFieldErrors({});
    setConfirmOpen(true);
  }

  function executeRecordSale() {
    if (saving) return;
    setSaving(true);
    setConfirmOpen(false);
    setFieldErrors({});

    const res = recordSale(
      {
        productId,
        quantity: quantity.trim() === '' ? Number.NaN : Number(quantity.trim()),
        date,
        note,
      },
      today,
    );

    setSaving(false);

    if (!res.ok) {
      setFieldErrors(mapFieldErrors(res.errors));
      return;
    }

    const prod = productById.get(productId);
    setBannerMessage(
      `Recorded sale of ${res.value.sale.quantity} ${prod?.unit ?? 'units'} of "${prod?.name ?? 'Product'}" (FEFO stock deducted).`,
    );
    setQuantity('');
    setNote('');
    refresh();
  }

  const selectedProduct = productById.get(productId);

  return (
    <section className="space-y-6">
      <PageHeader title="Sales History" />

      <CorruptStorageBanner
        visible={corruptWarning}
        onDismiss={() => {
          dismissCorruptWarning();
          setCorruptWarning(false);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="text-sm text-slate-700">
          <p className="font-medium text-slate-900">Stock vs. Historical Import</p>
          <p className="mt-0.5 text-slate-600">
            Recording a sale manually <strong>deducts stock</strong> (FEFO: earliest
            non-expired batch first). Importing past sales history from CSV/Excel{' '}
            <strong>does NOT change stock</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setImportOpen(true)}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Import CSV / Excel
        </button>
      </div>

      {bannerMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {bannerMessage}
        </div>
      )}

      {/* Manual Record Sale Form */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">
          Record Sale (Deducts Stock)
        </h2>

        {products.length === 0 ? (
          <p className="text-sm text-slate-600">
            Add products on the Register page before recording sales.
          </p>
        ) : (
          <form onSubmit={handleFormSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" noValidate>
            <div>
              <label
                htmlFor="sale-product"
                className="block text-sm font-medium text-slate-700"
              >
                Product
              </label>
              <select
                id="sale-product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              >
                {products.map((p) => {
                  const sup = supplierNameById.get(p.supplierId) ?? '';
                  const avail = sellableByProduct.get(p.id) ?? 0;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.strength ? ` ${p.strength}` : ''} ({sup}) — {avail} {p.unit} avail.
                    </option>
                  );
                })}
              </select>
              <FieldError message={fieldErrors.productId} />
            </div>

            <div>
              <label
                htmlFor="sale-qty"
                className="block text-sm font-medium text-slate-700"
              >
                Quantity ({selectedProduct?.unit ?? 'units'})
              </label>
              <input
                id="sale-qty"
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="Whole number > 0"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.quantity} />
            </div>

            <div>
              <label
                htmlFor="sale-date"
                className="block text-sm font-medium text-slate-700"
              >
                Sale date
              </label>
              <input
                id="sale-date"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <FieldError message={fieldErrors.date} />
            </div>

            <div>
              <label
                htmlFor="sale-note"
                className="block text-sm font-medium text-slate-700"
              >
                Note (optional)
              </label>
              <input
                id="sale-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-between pt-1">
              <FieldError message={fieldErrors.storage ?? fieldErrors.today} />
              <button
                type="submit"
                disabled={saving}
                className="ml-auto rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? 'Recording...' : 'Record sale'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filters & Sales List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="filter-sale-product"
                className="block text-xs font-medium text-slate-600"
              >
                Filter by product
              </label>
              <select
                id="filter-sale-product"
                value={filterProductId}
                onChange={(e) => setFilterProductId(e.target.value)}
                className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
              >
                <option value="">All products</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.strength ? ` ${p.strength}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-from-date"
                className="block text-xs font-medium text-slate-600"
              >
                From date
              </label>
              <input
                id="filter-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="filter-to-date"
                className="block text-xs font-medium text-slate-600"
              >
                To date
              </label>
              <input
                id="filter-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>

            {(filterProductId || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFilterProductId('');
                  setFromDate('');
                  setToDate('');
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
          </div>

          <p className="text-xs text-slate-600">
            Showing <strong>{filteredSales.length}</strong> sale(s), total{' '}
            <strong>{totalFilteredQty}</strong> unit(s)
          </p>
        </div>

        {filteredSales.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            {sales.length === 0
              ? 'No sales recorded yet. Record a sale above or import historical sales.'
              : 'No sales match the current filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((sale) => {
                  const prod = productById.get(sale.productId);
                  const supName = prod
                    ? (supplierNameById.get(prod.supplierId) ?? 'Unknown')
                    : 'Unknown';
                  return (
                    <tr key={sale.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {sale.date}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {prod?.name ?? 'Unknown product'}
                        {prod?.strength ? (
                          <span className="ml-1.5 text-xs font-normal text-slate-500">
                            {prod.strength}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{supName}</td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900">
                        {sale.quantity} {prod?.unit ?? ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Sale"
        message={`Record sale of ${quantity || 0} ${selectedProduct?.unit ?? 'units'} of "${selectedProduct?.name ?? ''}" on ${date}? This will deduct stock using FEFO.`}
        confirmLabel="Record sale"
        busy={saving}
        onConfirm={executeRecordSale}
        onCancel={() => setConfirmOpen(false)}
      />

      <SalesImportModal
        open={importOpen}
        today={today}
        onClose={() => setImportOpen(false)}
        onImported={(summary) => {
          setImportOpen(false);
          setBannerMessage(summary);
          refresh();
        }}
      />
    </section>
  );
}

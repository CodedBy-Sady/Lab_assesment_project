import { useMemo, useState } from 'react';
import { PageHeader } from '../../../shared/components/PageHeader';
import type { Product, SalesWindowDays, Supplier } from '../../../shared/types/types';
import { CorruptStorageBanner } from '../components/CorruptStorageBanner';
import { FieldError } from '../components/FieldError';
import { getProducts, getSales } from '../services/registerService';
import { updateDiscountRule } from '../services/rulesService';
import {
  calculateSalesSpeed,
  getSettings,
  updateSettings,
} from '../services/salesSpeedService';
import { dismissCorruptWarning, loadState } from '../services/storage';
import { getSuppliers } from '../services/suppliersService';
import { todayString } from '../utils/dates';
import { mapFieldErrors } from '../utils/formErrors';
import { normalizeText } from '../utils/text';

interface DraftDiscountRule {
  discountAllowed: boolean;
  maxDiscountPercent: string;
}

export function RulesPage() {
  const today = todayString();
  const [products, setProducts] = useState<Product[]>(() => getProducts());
  const [sales] = useState(() => getSales());
  const [suppliers] = useState<Supplier[]>(() => getSuppliers());
  const [windowDays, setWindowDays] = useState<SalesWindowDays>(
    () => getSettings().salesWindowDays,
  );
  const [corruptWarning, setCorruptWarning] = useState<boolean>(
    () => loadState().corruptWarning,
  );
  const [search, setSearch] = useState('');

  const [drafts, setDrafts] = useState<Record<string, DraftDiscountRule>>(() =>
    buildInitialDrafts(getProducts()),
  );
  const [rowErrors, setRowErrors] = useState<Record<string, Record<string, string>>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savedRowId, setSavedRowId] = useState<string | null>(null);
  const [windowError, setWindowError] = useState<string | null>(null);

  function buildInitialDrafts(list: Product[]): Record<string, DraftDiscountRule> {
    const map: Record<string, DraftDiscountRule> = {};
    for (const p of list) {
      map[p.id] = {
        discountAllowed: p.discountAllowed,
        maxDiscountPercent:
          p.maxDiscountPercent !== null ? String(p.maxDiscountPercent) : '',
      };
    }
    return map;
  }

  const supplierNameById = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers],
  );

  const filteredProducts = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return products;
    return products.filter((p) => {
      const sup = supplierNameById.get(p.supplierId) ?? '';
      return (
        p.name.toLowerCase().includes(q) ||
        (p.strength ?? '').toLowerCase().includes(q) ||
        sup.toLowerCase().includes(q)
      );
    });
  }, [products, search, supplierNameById]);

  const speedRows = useMemo(
    () =>
      products.map((product) => ({
        product,
        salesSpeed: calculateSalesSpeed(sales, product.id, windowDays, today),
        windowDays,
      })),
    [products, sales, windowDays, today],
  );

  function updateDraft(productId: string, patch: Partial<DraftDiscountRule>) {
    setDrafts((prev) => {
      const current = prev[productId] ?? {
        discountAllowed: false,
        maxDiscountPercent: '',
      };
      return {
        ...prev,
        [productId]: { ...current, ...patch },
      };
    });
    setSavedRowId((curr) => (curr === productId ? null : curr));
  }

  function handleSaveRow(productId: string) {
    if (savingRowId !== null) return;
    const draft = drafts[productId];
    if (!draft) return;

    setSavingRowId(productId);
    setRowErrors((prev) => ({ ...prev, [productId]: {} }));

    const result = updateDiscountRule(productId, {
      discountAllowed: draft.discountAllowed,
      maxDiscountPercent: draft.discountAllowed ? draft.maxDiscountPercent : null,
    });

    setSavingRowId(null);

    if (!result.ok) {
      setRowErrors((prev) => ({
        ...prev,
        [productId]: mapFieldErrors(result.errors),
      }));
      return;
    }

    const updatedProducts = getProducts();
    setProducts(updatedProducts);
    setDrafts((prev) => ({
      ...prev,
      [productId]: {
        discountAllowed: result.value.discountAllowed,
        maxDiscountPercent:
          result.value.maxDiscountPercent !== null
            ? String(result.value.maxDiscountPercent)
            : '',
      },
    }));
    setSavedRowId(productId);
  }

  function handleWindowChange(nextWindow: SalesWindowDays) {
    setWindowError(null);
    const res = updateSettings({ salesWindowDays: nextWindow });
    if (!res.ok) {
      setWindowError(res.errors.map((e) => e.message).join(' '));
      return;
    }
    setWindowDays(res.value.salesWindowDays);
  }

  return (
    <section className="space-y-8">
      <PageHeader title="Rules & Sales Speed" />

      <CorruptStorageBanner
        visible={corruptWarning}
        onDismiss={() => {
          dismissCorruptWarning();
          setCorruptWarning(false);
        }}
      />

      {/* FR6: Discount Rules */}
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Item-wise Discount Rules
            </h2>
            <p className="text-sm text-slate-600">
              Discounts default to disabled. Enable only for items that can be
              marked down when near expiry.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="rules-search" className="sr-only">
              Search products
            </label>
            <input
              id="rules-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {products.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No products in the register yet. Add products on the Register page first.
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
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Discount Allowed</th>
                  <th className="px-4 py-3">Max Discount %</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((product) => {
                  const draft = drafts[product.id] ?? {
                    discountAllowed: product.discountAllowed,
                    maxDiscountPercent:
                      product.maxDiscountPercent !== null
                        ? String(product.maxDiscountPercent)
                        : '',
                  };
                  const errs = rowErrors[product.id] ?? {};
                  const isSaving = savingRowId === product.id;

                  return (
                    <tr key={product.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {product.name}
                        {product.strength ? (
                          <span className="ml-1.5 text-xs font-normal text-slate-500">
                            {product.strength}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {supplierNameById.get(product.supplierId) ?? 'Unknown'}
                      </td>
                      <td className="px-4 py-3">
                        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            aria-label={`Allow discount for ${product.name}`}
                            checked={draft.discountAllowed}
                            onChange={(e) =>
                              updateDraft(product.id, {
                                discountAllowed: e.target.checked,
                                maxDiscountPercent: e.target.checked
                                  ? draft.maxDiscountPercent
                                  : '',
                              })
                            }
                            className="h-4 w-4 rounded border-slate-300 text-slate-900"
                          />
                          <span>{draft.discountAllowed ? 'Allowed' : 'No'}</span>
                        </label>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          aria-label={`Max discount percent for ${product.name}`}
                          min={0.01}
                          max={100}
                          step="any"
                          disabled={!draft.discountAllowed}
                          value={draft.discountAllowed ? draft.maxDiscountPercent : ''}
                          onChange={(e) =>
                            updateDraft(product.id, {
                              maxDiscountPercent: e.target.value,
                            })
                          }
                          placeholder={draft.discountAllowed ? 'e.g. 15' : '—'}
                          className="w-28 rounded-md border border-slate-300 px-2.5 py-1 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none"
                        />
                        <FieldError message={errs.maxDiscountPercent ?? errs.storage} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {savedRowId === product.id && (
                            <span className="text-xs font-medium text-emerald-700">
                              Saved
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSaveRow(product.id)}
                            className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            {isSaving ? 'Saving...' : 'Save'}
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
      </div>

      {/* FR8: Sales Speed & Window */}
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Sales Speed (Units / Day)
            </h2>
            <p className="text-sm text-slate-600">
              Calculated from recorded and imported sales over the selected window.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="sales-window-select"
              className="text-sm font-medium text-slate-700"
            >
              Sales window:
            </label>
            <select
              id="sales-window-select"
              value={windowDays}
              onChange={(e) =>
                handleWindowChange(Number(e.target.value) as SalesWindowDays)
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            >
              <option value={30}>Last 30 days</option>
              <option value={60}>Last 60 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>
        </div>

        {windowError && <FieldError message={windowError} />}

        {speedRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No products to calculate sales speed for yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Sales Speed</th>
                  <th className="px-4 py-3">Window Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {speedRows.map(({ product, salesSpeed, windowDays: usedWindow }) => (
                  <tr key={product.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {product.name}
                      {product.strength ? (
                        <span className="ml-1.5 text-xs font-normal text-slate-500">
                          {product.strength}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {salesSpeed === null ? (
                        <span className="text-slate-400">Unknown (no history)</span>
                      ) : (
                        <span>
                          {salesSpeed.toFixed(2)} {product.unit}/day
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{usedWindow} days</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

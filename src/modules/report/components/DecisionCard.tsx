import type {
  DecisionActionType,
  DecisionItem,
  UrgencyLevel,
} from '../types/reportTypes';
import {
  formatBdt,
  formatDateLong,
  formatMonthYear,
} from '../utils/formatters';
import { DecisionButtons } from './DecisionButtons';

interface DecisionCardProps {
  item: DecisionItem;
  submitting?: boolean;
  onSelectAction: (item: DecisionItem, action: DecisionActionType) => void;
}

const URGENCY_STYLES: Record<UrgencyLevel, string> = {
  Critical: 'bg-rose-100 text-rose-800 border-rose-200',
  High: 'bg-amber-100 text-amber-800 border-amber-200',
  Medium: 'bg-sky-100 text-sky-800 border-sky-200',
  Low: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function DecisionCard({
  item,
  submitting = false,
  onSelectAction,
}: DecisionCardProps) {
  const isDeadlineApproaching = item.returnDeadlineStatus === 'APPROACHING';
  const isReturnNotAccepted = item.returnDeadlineStatus === 'NOT_ACCEPTED';
  const isDeadlinePassed =
    item.returnDeadlineStatus === 'PASSED' ||
    (!isReturnNotAccepted && !item.availableActions.includes('RETURNED'));

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition-shadow hover:shadow-sm">
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {item.productName}
            </h3>
            {item.strength && !item.productName.includes(item.strength) && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                {item.strength}
              </span>
            )}
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${URGENCY_STYLES[item.urgency]}`}
            >
              Urgency: {item.urgency}
            </span>
            {item.wasSnoozed && (
              <span className="inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-800">
                Snooze Ended
              </span>
            )}
            {item.confidence === 'low' && (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                Low sales data
              </span>
            )}
            {item.discountAllowed && item.maxDiscountPercent !== null && (
              <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800">
                Max discount {item.maxDiscountPercent}%
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>ID: {item.productId}</span>
            {item.sku && <span>SKU: {item.sku}</span>}
            <span>Batch: {item.batchId}</span>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <div className="text-xs font-medium text-slate-500">
            Estimated Impact
          </div>
          <div className="text-base font-bold text-slate-900">
            {formatBdt(item.potentialValue)}
          </div>
        </div>
      </div>

      {/* Key metrics grid */}
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
        <div>
          <dt className="font-medium text-slate-500">Quantity</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {item.quantity} {item.unit}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Expiry</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {formatMonthYear(item.expiryDate)}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Supplier</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {item.supplier}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Sales Movement</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {item.salesStatus}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Return Deadline</dt>
          <dd
            className={`mt-0.5 font-semibold ${
              isDeadlinePassed
                ? 'text-rose-700'
                : isDeadlineApproaching
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {item.returnDeadline
              ? formatDateLong(item.returnDeadline)
              : 'Not available'}
          </dd>
        </div>
      </dl>

      {/* Reason explanation */}
      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-700">
        <span className="font-semibold text-slate-900">Reason: </span>
        {item.riskReason}
      </div>

      {/* Deadline alerts */}
      {isDeadlineApproaching && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          Warning: Supplier return deadline is approaching (
          {formatDateLong(item.returnDeadline)}).
        </div>
      )}

      {isReturnNotAccepted && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700">
          Supplier does not accept returns for this product.
        </div>
      )}

      {isDeadlinePassed && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
          Supplier return deadline has passed — returning this product is no
          longer available.
        </div>
      )}

      {/* Action buttons */}
      <div className="mt-4 border-t border-slate-100 pt-3">
        <DecisionButtons
          item={item}
          disabled={submitting}
          onSelectAction={onSelectAction}
        />
      </div>
    </article>
  );
}

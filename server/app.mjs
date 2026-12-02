import {
  applyModuleBSnapshotToDb,
  getPharmacyLocalTimestamp,
  withStore,
} from './store.mjs';
import { addDaysIso } from './fixtures/moduleBSeed.mjs';
import { sortByModuleBPriority } from './adapters/moduleBAdapter.mjs';

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function getPendingDecisions(db) {
  return sortByModuleBPriority(
    db.decisions.filter((d) => d.status === 'PENDING'),
  );
}

function isUrgentItem(item) {
  return item.urgency === 'Critical' || item.urgency === 'High';
}

function computeFinancialSummaryData(db, { range, startDate, endDate, today }) {
  let effectiveStart = today;
  let effectiveEnd = today;

  if (range === 'week') {
    effectiveStart = addDaysIso(today, -6);
    effectiveEnd = today;
  } else if (range === 'month') {
    effectiveStart = `${today.slice(0, 7)}-01`;
    effectiveEnd = today;
  } else if (range === 'custom') {
    effectiveStart = startDate || today;
    effectiveEnd = endDate || today;
  }

  const inRangeHistory = db.history.filter((entry) => {
    return (
      entry.decisionDate >= effectiveStart && entry.decisionDate <= effectiveEnd
    );
  });

  // Only count confirmed RETURNED and confirmed DISCOUNTED items
  let returnedStockValue = 0;
  let discountedStockValue = 0;
  let actualSavings = 0;
  let discountMarkdownLoss = 0;
  let hasReturnedValue = false;
  let hasDiscountedValue = false;

  for (const entry of inRangeHistory) {
    const impact = entry.financialImpact;
    if (!impact) continue;

    if (entry.actionType === 'RETURNED' && entry.status === 'COMPLETED') {
      if (typeof impact.stockValue === 'number') {
        returnedStockValue += impact.stockValue;
        hasReturnedValue = true;
      }
      if (typeof impact.actualSavings === 'number') {
        actualSavings += impact.actualSavings;
      }
    } else if (
      entry.actionType === 'DISCOUNTED' &&
      entry.status === 'COMPLETED'
    ) {
      if (typeof impact.stockValue === 'number') {
        discountedStockValue += impact.stockValue;
        hasDiscountedValue = true;
      }
      if (typeof impact.actualSavings === 'number') {
        actualSavings += impact.actualSavings;
      }
      if (typeof impact.estimatedLoss === 'number') {
        discountMarkdownLoss += impact.estimatedLoss;
      }
    }
  }

  const confirmedReturns = inRangeHistory.filter(
    (h) => h.actionType === 'RETURNED' && h.status === 'COMPLETED',
  );
  const confirmedDiscounts = inRangeHistory.filter(
    (h) => h.actionType === 'DISCOUNTED' && h.status === 'COMPLETED',
  );

  // Expired inventory loss from Module A/B register
  const expiredItems = db.inventory.filter(
    (item) => item.stockStatus === 'Expired' || item.riskStatus === 'Lost',
  );
  let hasExpiredCost = false;
  const expiredLoss = expiredItems.reduce((sum, item) => {
    if (typeof item.unitValue === 'number') {
      hasExpiredCost = true;
      return sum + item.unitValue * item.quantity;
    }
    return sum;
  }, 0);

  // Current pending + watch stock value at risk (excluding already completed/returned/discounted)
  const pendingDecisions = getPendingDecisions(db);
  const hasPendingValue = pendingDecisions.some(
    (d) => typeof d.potentialValue === 'number',
  );
  const pendingValueAtRisk = pendingDecisions.reduce(
    (sum, d) =>
      sum + (typeof d.potentialValue === 'number' ? d.potentialValue : 0),
    0,
  );
  const hasWatchValue = db.watchItems.some(
    (w) => typeof w.estimatedStockValue === 'number',
  );
  const watchValueAtRisk = db.watchItems.reduce(
    (sum, w) =>
      sum +
      (typeof w.estimatedStockValue === 'number' ? w.estimatedStockValue : 0),
    0,
  );

  // Potential savings: estimated recoverable amount on currently pending active decisions
  // computed strictly from Module B's recovery rates (not 100% assumed)
  let hasPotentialSavingsValue = false;
  const potentialSavings = pendingDecisions.reduce((sum, d) => {
    if (typeof d.potentialValue !== 'number') return sum;
    hasPotentialSavingsValue = true;
    if (d.availableActions.includes('RETURNED')) {
      return sum + Math.round(d.potentialValue * (d.returnRecoveryRate ?? 1));
    }
    if (d.availableActions.includes('DISCOUNTED')) {
      return (
        sum + Math.round(d.potentialValue * (d.discountRecoveryRate ?? 0.7))
      );
    }
    return sum;
  }, 0);

  const hasAtRiskItems =
    pendingDecisions.length > 0 || db.watchItems.length > 0;
  const hasAnyAtRiskValue = hasPendingValue || hasWatchValue;
  const hasAnySavingsRecord = hasReturnedValue || hasDiscountedValue;
  const hasConfirmedActions =
    confirmedReturns.length > 0 || confirmedDiscounts.length > 0;

  const estimatedLoss =
    expiredItems.length > 0 && !hasExpiredCost && !hasDiscountedValue
      ? null
      : discountMarkdownLoss + expiredLoss;

  const potentialValueAtRisk =
    hasAtRiskItems && !hasAnyAtRiskValue
      ? null
      : pendingValueAtRisk + watchValueAtRisk;

  return {
    range,
    startDate: effectiveStart,
    endDate: effectiveEnd,
    currency: 'BDT',
    symbol: '৳',
    returnedStockValue:
      confirmedReturns.length > 0 && !hasReturnedValue
        ? null
        : returnedStockValue,
    discountedStockValue:
      confirmedDiscounts.length > 0 && !hasDiscountedValue
        ? null
        : discountedStockValue,
    actualSavings:
      hasConfirmedActions && !hasAnySavingsRecord ? null : actualSavings,
    potentialSavings:
      pendingDecisions.length > 0 && !hasPotentialSavingsValue
        ? null
        : potentialSavings,
    estimatedLoss,
    potentialValueAtRisk,
    breakdown: {
      pendingDecisionsValueAtRisk:
        pendingDecisions.length > 0 && !hasPendingValue
          ? null
          : pendingValueAtRisk,
      watchItemsValueAtRisk:
        db.watchItems.length > 0 && !hasWatchValue ? null : watchValueAtRisk,
      discountMarkdownLoss,
      expiredStockLoss:
        expiredItems.length > 0 && !hasExpiredCost ? null : expiredLoss,
      confirmedReturnsCount: confirmedReturns.length,
      confirmedDiscountsCount: confirmedDiscounts.length,
    },
  };
}

export async function handleApiRequest(req, res, options = {}) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.end();
    return true;
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const pathname = parsedUrl.pathname;
  if (!pathname.startsWith('/api')) {
    return false;
  }

  // Optional test header for verifying pharmacy-local date advancement / snooze expiry
  const overrideDate =
    req.headers['x-pharmacy-date'] ||
    parsedUrl.searchParams.get('asOfDate') ||
    options.overrideDate ||
    null;

  const storeOpts = {
    dbPath: options.dbPath,
    overrideDate:
      typeof overrideDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(overrideDate)
        ? overrideDate
        : null,
  };

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname === '/api/dashboard') {
      const payload = await withStore((db, { today }) => {
        const pending = getPendingDecisions(db);
        const limit = db.settings.maxVisibleDecisions || 10;
        const topDecisions = pending.slice(0, limit);
        const completedToday = db.history.filter(
          (h) =>
            h.decisionDate === today &&
            (h.actionType === 'RETURNED' ||
              h.actionType === 'DISCOUNTED' ||
              h.actionType === 'DISMISSED'),
        ).length;

        const hasRiskValue =
          pending.some((d) => typeof d.potentialValue === 'number') ||
          db.watchItems.some((w) => typeof w.estimatedStockValue === 'number');
        const hasRiskItems = pending.length > 0 || db.watchItems.length > 0;

        const potentialValueAtRisk =
          hasRiskItems && !hasRiskValue
            ? null
            : pending.reduce(
                (sum, d) =>
                  sum +
                  (typeof d.potentialValue === 'number' ? d.potentialValue : 0),
                0,
              ) +
              db.watchItems.reduce(
                (sum, w) =>
                  sum +
                  (typeof w.estimatedStockValue === 'number'
                    ? w.estimatedStockValue
                    : 0),
                0,
              );

        return {
          currentDate: today,
          cycleId: db.currentCycleId,
          settings: db.settings,
          summary: {
            decisionsToday: pending.length,
            urgentDecisions: pending.filter(isUrgentItem).length,
            watchItems: db.watchItems.length,
            completedToday,
            potentialValueAtRisk,
          },
          topDecisions,
          totalDecisionsCount: pending.length,
          shownDecisionsCount: topDecisions.length,
          remainingCount: Math.max(0, pending.length - topDecisions.length),
          watchPreview: db.watchItems.slice(0, 4),
          recentActivity: db.history.slice(0, 6),
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/decisions/today') {
      const payload = await withStore((db, { today }) => {
        const pending = getPendingDecisions(db);
        const limit = db.settings.maxVisibleDecisions || 10;
        const items = pending.slice(0, limit);
        return {
          currentDate: today,
          cycleId: db.currentCycleId,
          visibleLimit: limit,
          totalCount: pending.length,
          shownCount: items.length,
          remainingCount: Math.max(0, pending.length - items.length),
          items,
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/decisions/all') {
      const payload = await withStore((db, { today }) => {
        const pending = getPendingDecisions(db);
        return {
          currentDate: today,
          cycleId: db.currentCycleId,
          totalCount: pending.length,
          items: pending,
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/decisions/watch') {
      const filter = parsedUrl.searchParams.get('filter') || 'all';
      const supplier = parsedUrl.searchParams.get('supplier') || 'all';
      const expiryMonth = parsedUrl.searchParams.get('expiryMonth') || 'all';

      const payload = await withStore((db, { today }) => {
        const allWatch = db.watchItems;
        const suppliers = Array.from(
          new Set(allWatch.map((w) => w.supplier)),
        ).sort();
        const expiryMonths = Array.from(
          new Set(
            allWatch
              .map((w) => (w.expiryDate || '').slice(0, 7))
              .filter(Boolean),
          ),
        ).sort();

        const filtered = allWatch.filter((item) => {
          if (
            filter === 'slow_moving' &&
            item.watchCategory !== 'Slow Moving'
          ) {
            return false;
          }
          if (
            filter === 'expiring_soon' &&
            item.watchCategory !== 'Expiring Soon'
          ) {
            return false;
          }
          if (supplier !== 'all' && item.supplier !== supplier) {
            return false;
          }
          if (
            expiryMonth !== 'all' &&
            !(item.expiryDate || '').startsWith(expiryMonth)
          ) {
            return false;
          }
          return true;
        });

        return {
          currentDate: today,
          totalCount: allWatch.length,
          filteredCount: filtered.length,
          items: filtered,
          suppliers,
          expiryMonths,
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    const actionMatch = pathname.match(/^\/api\/decisions\/([^/]+)\/action$/);
    if (req.method === 'POST' && actionMatch) {
      const decisionId = decodeURIComponent(actionMatch[1]);
      let body;
      try {
        body = await readBody(req);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }

      const outcome = await withStore((db, { today }) => {
        const item = db.decisions.find((d) => d.decisionId === decisionId);
        if (!item) {
          return {
            status: 404,
            body: {
              error: `Decision "${decisionId}" not found in current cycle.`,
            },
          };
        }

        if (
          body.decisionCycleId &&
          body.decisionCycleId !== item.decisionCycleId
        ) {
          return {
            status: 409,
            body: {
              error:
                'Decision cycle mismatch. Please refresh to load the latest daily cycle.',
            },
          };
        }

        if (
          item.status === 'RETURNED' ||
          item.status === 'DISCOUNTED' ||
          item.status === 'DISMISSED'
        ) {
          return {
            status: 409,
            body: {
              error: `Decision "${decisionId}" has already been recorded as ${item.status}.`,
            },
          };
        }

        const action =
          typeof body.action === 'string' ? body.action.toUpperCase() : '';
        if (!['RETURNED', 'DISCOUNTED', 'DISMISS', 'SNOOZE'].includes(action)) {
          return {
            status: 400,
            body: {
              error:
                'Invalid action. Expected RETURNED, DISCOUNTED, DISMISS, or SNOOZE.',
            },
          };
        }

        if (!item.availableActions.includes(action)) {
          return {
            status: 400,
            body: {
              error: `Action "${action}" is not permitted for ${item.productName}.`,
            },
          };
        }

        if (action === 'DISCOUNTED' && !item.discountAllowed) {
          return {
            status: 400,
            body: {
              error:
                item.discountRestrictionReason ||
                'Discounting is not permitted for this product.',
            },
          };
        }

        const tz = db.settings?.pharmacyTimeZone || 'Asia/Dhaka';
        const timestamp = getPharmacyLocalTimestamp(tz);
        const note =
          typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

        let quantity = item.quantity;
        if (action === 'RETURNED' || action === 'DISCOUNTED') {
          const parsedQty = Number(body.quantity ?? item.quantity);
          if (
            !Number.isInteger(parsedQty) ||
            parsedQty < 1 ||
            parsedQty > item.quantity
          ) {
            return {
              status: 400,
              body: {
                error: `Quantity must be a whole number between 1 and ${item.quantity}.`,
              },
            };
          }
          quantity = parsedQty;
        }

        let snoozeUntil = null;
        if (action === 'SNOOZE') {
          snoozeUntil = body.snoozeUntil;
          if (
            typeof snoozeUntil !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(snoozeUntil)
          ) {
            return {
              status: 400,
              body: {
                error: 'Please select a valid snooze date (YYYY-MM-DD).',
              },
            };
          }
          if (snoozeUntil <= today) {
            return {
              status: 400,
              body: {
                error: 'Snooze date must be after today.',
              },
            };
          }
        }

        // Compute financial impact strictly from Module B unitValue & recovery rates
        let financialImpact = null;
        const hasUnitValue = typeof item.unitValue === 'number';
        if (action === 'RETURNED' && hasUnitValue) {
          const stockValue = Math.round(quantity * item.unitValue);
          const actualSavings = Math.round(
            stockValue * (item.returnRecoveryRate ?? 1.0),
          );
          financialImpact = {
            stockValue,
            actualSavings,
            estimatedLoss: Math.max(0, stockValue - actualSavings),
          };
        } else if (action === 'DISCOUNTED' && hasUnitValue) {
          const stockValue = Math.round(quantity * item.unitValue);
          const actualSavings = Math.round(
            stockValue * (item.discountRecoveryRate ?? 0.7),
          );
          financialImpact = {
            stockValue,
            actualSavings,
            estimatedLoss: Math.max(0, stockValue - actualSavings),
          };
        } else if (action === 'DISMISS' && hasUnitValue) {
          financialImpact = {
            stockValue: Math.round(item.quantity * item.unitValue),
            actualSavings: 0,
            estimatedLoss: 0,
          };
        }

        // Update decision state
        if (action === 'SNOOZE') {
          item.status = 'SNOOZED';
          item.snoozeUntil = snoozeUntil;
        } else if (action === 'DISMISS') {
          item.status = 'DISMISSED';
          item.snoozeUntil = null;
        } else {
          item.status = action;
          item.snoozeUntil = null;
        }

        item.actedAt = timestamp;
        item.actedQuantity = quantity;
        item.financialImpact = financialImpact;
        item.note = note || null;

        const historyActionType =
          action === 'DISMISS'
            ? 'DISMISSED'
            : action === 'SNOOZE'
              ? 'SNOOZED'
              : action;
        const historyStatus =
          action === 'SNOOZE'
            ? 'SNOOZED'
            : action === 'DISMISS'
              ? 'DISMISSED'
              : 'COMPLETED';

        const historyEntry = {
          historyId: `HIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          decisionId: item.decisionId,
          decisionCycleId: item.decisionCycleId,
          productId: item.productId,
          sku: item.sku,
          batchId: item.batchId,
          productName: item.productName,
          strength: item.strength,
          supplier: item.supplier,
          actionType: historyActionType,
          quantity,
          unit: item.unit,
          decisionDate: today,
          timestamp,
          snoozeUntil,
          financialImpact,
          note: note || null,
          status: historyStatus,
        };

        db.history.unshift(historyEntry);

        return {
          __mutated: true,
          data: {
            status: 200,
            body: {
              success: true,
              decision: item,
              historyEntry,
              currentDate: today,
            },
          },
        };
      }, storeOpts);

      return sendJson(res, outcome.status, outcome.body);
    }

    if (req.method === 'GET' && pathname === '/api/decisions/history') {
      const status = (
        parsedUrl.searchParams.get('status') || 'all'
      ).toUpperCase();
      const supplier = parsedUrl.searchParams.get('supplier') || 'all';
      const search = (parsedUrl.searchParams.get('search') || '')
        .trim()
        .toLowerCase();
      const startDate = parsedUrl.searchParams.get('startDate') || '';
      const endDate = parsedUrl.searchParams.get('endDate') || '';

      const payload = await withStore((db) => {
        const suppliers = Array.from(
          new Set(db.history.map((h) => h.supplier).filter(Boolean)),
        ).sort();

        const items = db.history.filter((entry) => {
          if (status !== 'ALL') {
            if (status === 'DISMISSED' && entry.actionType !== 'DISMISSED')
              return false;
            if (status === 'SNOOZED' && entry.actionType !== 'SNOOZED')
              return false;
            if (status === 'RETURNED' && entry.actionType !== 'RETURNED')
              return false;
            if (status === 'DISCOUNTED' && entry.actionType !== 'DISCOUNTED')
              return false;
          }
          if (supplier !== 'all' && entry.supplier !== supplier) return false;
          if (startDate && entry.decisionDate < startDate) return false;
          if (endDate && entry.decisionDate > endDate) return false;
          if (search) {
            const hay =
              `${entry.productName} ${entry.productId} ${entry.sku || ''} ${entry.supplier}`.toLowerCase();
            if (!hay.includes(search)) return false;
          }
          return true;
        });

        return {
          totalCount: db.history.length,
          filteredCount: items.length,
          items,
          suppliers,
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/inventory/search') {
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const filter = parsedUrl.searchParams.get('filter') || 'all';
      const supplier = parsedUrl.searchParams.get('supplier') || 'all';
      const sortBy = parsedUrl.searchParams.get('sortBy') || 'productName';
      const sortDir =
        parsedUrl.searchParams.get('sortDir') === 'desc' ? 'desc' : 'asc';
      const page = Math.max(1, Number(parsedUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(
        50,
        Math.max(5, Number(parsedUrl.searchParams.get('pageSize') || 12)),
      );

      const payload = await withStore((db, { today }) => {
        const suppliers = Array.from(
          new Set(db.inventory.map((i) => i.supplier).filter(Boolean)),
        ).sort();

        const ninetyDaysOut = addDaysIso(today, 90);

        const filtered = db.inventory.filter((item) => {
          if (filter === 'at_risk') {
            if (
              item.riskStatus !== 'ActToday' &&
              item.riskStatus !== 'DiscountOnly'
            ) {
              return false;
            }
          } else if (filter === 'watch') {
            if (item.riskStatus !== 'Watch') return false;
          } else if (filter === 'expiring_soon') {
            if (
              item.stockStatus === 'Expired' ||
              item.expiryDate < today ||
              item.expiryDate > ninetyDaysOut
            ) {
              return false;
            }
          } else if (filter === 'expired') {
            if (item.stockStatus !== 'Expired' && item.riskStatus !== 'Lost') {
              return false;
            }
          }

          if (supplier !== 'all' && item.supplier !== supplier) return false;

          if (q) {
            const hay =
              `${item.productName} ${item.productId} ${item.sku || ''} ${item.strength || ''} ${item.supplier} ${item.batchId}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        filtered.sort((a, b) => {
          let cmp = 0;
          if (sortBy === 'quantity') {
            cmp = a.quantity - b.quantity;
          } else if (sortBy === 'expiryDate') {
            cmp = (a.expiryDate || '').localeCompare(b.expiryDate || '');
          } else if (sortBy === 'supplier') {
            cmp = (a.supplier || '').localeCompare(b.supplier || '');
          } else {
            cmp = (a.productName || '').localeCompare(b.productName || '');
          }
          return sortDir === 'desc' ? -cmp : cmp;
        });

        const totalCount = filtered.length;
        const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
        const safePage = Math.min(page, totalPages);
        const startIdx = (safePage - 1) * pageSize;
        const items = filtered.slice(startIdx, startIdx + pageSize);

        return {
          totalRegisterCount: db.inventory.length,
          totalCount,
          page: safePage,
          pageSize,
          totalPages,
          items,
          suppliers,
        };
      }, storeOpts);

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/financial-summary') {
      const range = parsedUrl.searchParams.get('range') || 'month';
      const startDate = parsedUrl.searchParams.get('startDate') || null;
      const endDate = parsedUrl.searchParams.get('endDate') || null;

      const payload = await withStore(
        (db, { today }) =>
          computeFinancialSummaryData(db, {
            range,
            startDate,
            endDate,
            today,
          }),
        storeOpts,
      );

      return sendJson(res, 200, payload);
    }

    if (req.method === 'GET' && pathname === '/api/settings') {
      const payload = await withStore((db) => db.settings, storeOpts);
      return sendJson(res, 200, payload);
    }

    if (req.method === 'PATCH' && pathname === '/api/settings') {
      let body;
      try {
        body = await readBody(req);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }

      const outcome = await withStore((db) => {
        if (body.maxVisibleDecisions !== undefined) {
          const limit = Number(body.maxVisibleDecisions);
          if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            return {
              status: 400,
              body: {
                error:
                  'maxVisibleDecisions must be a whole number between 1 and 100.',
              },
            };
          }
          db.settings.maxVisibleDecisions = limit;
        }
        return {
          __mutated: true,
          data: { status: 200, body: db.settings },
        };
      }, storeOpts);

      return sendJson(res, outcome.status, outcome.body);
    }

    if (req.method === 'POST' && pathname === '/api/module-b/snapshot') {
      let body;
      try {
        body = await readBody(req);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }

      const result = await withStore((db, { today }) => {
        applyModuleBSnapshotToDb(db, body, today);
        return {
          __mutated: true,
          data: {
            success: true,
            cycleId: db.currentCycleId,
            cycleDate: db.currentCycleDate,
            decisionsCount: db.decisions.length,
            watchCount: db.watchItems.length,
          },
        };
      }, storeOpts);

      return sendJson(res, 200, result);
    }

    return sendJson(res, 404, { error: `Unknown API route: ${pathname}` });
  } catch (error) {
    return sendJson(res, 500, {
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
}

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialSeed } from './fixtures/moduleBSeed.mjs';
import {
  adaptModuleBDecisionItem,
  adaptModuleBWatchItem,
  sortByModuleBPriority,
} from './adapters/moduleBAdapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'data', 'db.json');

let writeQueue = Promise.resolve();

export function getPharmacyLocalDate(
  timeZone = 'Asia/Dhaka',
  date = new Date(),
) {
  // en-CA formats reliably as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getPharmacyLocalTimestamp(
  timeZone = 'Asia/Dhaka',
  date = new Date(),
) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}+06:00`;
}

function buildInitialDb(dbPath) {
  const today = getPharmacyLocalDate('Asia/Dhaka');
  const seed = createInitialSeed(today);
  const cycleId = `CYCLE-${today}`;

  const decisions = sortByModuleBPriority(
    seed.moduleBDecisions.map((item) =>
      adaptModuleBDecisionItem(item, cycleId),
    ),
  ).map((item) => ({
    ...item,
    status: 'PENDING',
    snoozeUntil: null,
    lastSnoozedUntil: null,
    wasSnoozed: false,
    actedAt: null,
    actedQuantity: null,
    financialImpact: null,
    note: null,
  }));

  const watchItems = seed.moduleBWatch.map((item) =>
    adaptModuleBWatchItem(item),
  );

  return {
    schemaVersion: 1,
    settings: {
      maxVisibleDecisions: 10,
      pharmacyTimeZone: 'Asia/Dhaka',
    },
    currentCycleDate: today,
    currentCycleId: cycleId,
    decisions,
    watchItems,
    inventory: seed.moduleARegister,
    history: seed.initialHistory,
    _meta: {
      dbPath,
      lastSyncedAt: new Date().toISOString(),
    },
  };
}

async function readJsonFile(dbPath) {
  const raw = await fs.readFile(dbPath, 'utf8');
  return JSON.parse(raw);
}

async function writeJsonFile(dbPath, data) {
  const dir = path.dirname(dbPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, dbPath);
}

/**
 * Synchronizes decision cycles and evaluates snoozed items on the backend
 * against the current pharmacy-local date.
 *
 * - When the date advances to a new cycle, unresolved/new Module B items enter
 *   the new cycle cleanly; old DISMISSED decisions from prior cycles do NOT
 *   suppress new-cycle alerts.
 * - When a snoozed decision's `snoozeUntil <= today`, it automatically wakes
 *   up to PENDING if still unresolved and still present in Module B's feed,
 *   while preserving the original SNOOZED entry in history.
 */
export function syncCycleAndSnoozes(db, overrideDate = null) {
  const tz = db.settings?.pharmacyTimeZone || 'Asia/Dhaka';
  const today = overrideDate || getPharmacyLocalDate(tz);
  let changed = false;

  // 1. Advance cycle if pharmacy-local date changed
  if (db.currentCycleDate !== today) {
    const newCycleId = `CYCLE-${today}`;
    const nextDecisions = [];

    for (const d of db.decisions) {
      // Carry forward pending or snoozed decisions into the new cycle,
      // and allow previously dismissed items to regenerate if Module B still
      // reports them in the active feed (new cycle).
      if (d.status === 'PENDING' || d.status === 'SNOOZED') {
        nextDecisions.push({
          ...d,
          decisionCycleId: newCycleId,
        });
      } else if (d.status === 'DISMISSED') {
        nextDecisions.push({
          ...d,
          decisionCycleId: newCycleId,
          status: 'PENDING',
          actedAt: null,
          actedQuantity: null,
          financialImpact: null,
          note: null,
        });
      }
      // RETURNED / DISCOUNTED items from the completed prior cycle stay in history,
      // not re-queued unless Module B publishes a new batch/decision.
    }

    db.decisions = sortByModuleBPriority(nextDecisions);
    db.currentCycleDate = today;
    db.currentCycleId = newCycleId;
    changed = true;
  }

  // 2. Evaluate snoozed decisions on backend
  for (const d of db.decisions) {
    if (d.status === 'SNOOZED' && d.snoozeUntil && d.snoozeUntil <= today) {
      // Check if still relevant according to Module B category
      if (d.category === 'DECISION_REQUIRED') {
        d.status = 'PENDING';
        d.lastSnoozedUntil = d.snoozeUntil;
        d.snoozeUntil = null;
        d.wasSnoozed = true;
      } else {
        d.status = 'RESOLVED_BY_ENGINE';
        d.snoozeUntil = null;
      }
      changed = true;
    }
  }

  return { today, changed };
}

export async function withStore(mutatorOrReader, options = {}) {
  const dbPath = options.dbPath || DEFAULT_DB_PATH;
  const overrideDate = options.overrideDate || null;

  const task = writeQueue.then(async () => {
    let db;
    let needsWrite = false;

    try {
      db = await readJsonFile(dbPath);
    } catch {
      db = buildInitialDb(dbPath);
      needsWrite = true;
    }

    const { today, changed } = syncCycleAndSnoozes(db, overrideDate);
    if (changed) needsWrite = true;

    const result = await mutatorOrReader(db, { today });
    if (result && result.__mutated) {
      needsWrite = true;
    }

    if (needsWrite) {
      db._meta = {
        dbPath,
        lastSyncedAt: new Date().toISOString(),
      };
      await writeJsonFile(dbPath, db);
    }

    return result && result.__mutated ? result.data : result;
  });

  writeQueue = task.catch(() => {});
  return task;
}

/**
 * Applies a fresh Module B snapshot (decisions + watch items + optional cycleDate)
 * without re-calculating any risk logic in Module C.
 *
 * - Preserves completed (RETURNED / DISCOUNTED) and current-cycle DISMISSED
 *   decisions by matching `decisionId` or (`productId` + `batchId` + `decisionCycleId`).
 * - Preserves active SNOOZED schedules; if a snoozed item is removed by Module B
 *   (no longer risky), it will not reappear as active.
 * - Automatically moves Watch items into Today's Decisions when Module B promotes them!
 */
export function applyModuleBSnapshotToDb(db, snapshot, today) {
  const cycleDate = snapshot.cycleDate || today;
  const cycleId = snapshot.cycleId || `CYCLE-${cycleDate}`;
  const isNewCycle = cycleId !== db.currentCycleId;

  if (snapshot.source === 'MODULE_AB_LIVE' && !db.liveMode) {
    db.liveMode = true;
    db.history = (db.history || []).filter((entry) => !entry.isSeed);
  }

  if (isNewCycle) {
    db.currentCycleDate = cycleDate;
    db.currentCycleId = cycleId;
  }

  const incomingDecisions = sortByModuleBPriority(
    (snapshot.decisions || []).map((item) =>
      adaptModuleBDecisionItem(item, cycleId),
    ),
  );
  const incomingWatch = (snapshot.watchItems || []).map((item) =>
    adaptModuleBWatchItem(item),
  );

  const existingByKey = new Map();
  for (const prev of db.decisions) {
    existingByKey.set(prev.decisionId, prev);
    existingByKey.set(`${prev.productId}::${prev.batchId}`, prev);
  }

  const mergedDecisions = incomingDecisions.map((incoming) => {
    const prev =
      existingByKey.get(incoming.decisionId) ||
      existingByKey.get(`${incoming.productId}::${incoming.batchId}`);

    if (!prev) {
      return {
        ...incoming,
        status: 'PENDING',
        snoozeUntil: null,
        lastSnoozedUntil: null,
        wasSnoozed: false,
        actedAt: null,
        actedQuantity: null,
        financialImpact: null,
        note: null,
      };
    }

    // In a brand new cycle:
    // - DISMISSED items regenerate so future cycles aren't permanently suppressed.
    // - Partially RETURNED items with remaining stock regenerate.
    // - DISCOUNTED items stay completed unless new stock increased batch quantity.
    const shouldRegenerate =
      isNewCycle &&
      (prev.status === 'DISMISSED' ||
        (prev.status === 'RETURNED' && incoming.quantity > 0) ||
        (prev.status === 'DISCOUNTED' &&
          incoming.quantity > (prev.actedQuantity ?? incoming.quantity)));

    if (shouldRegenerate) {
      return {
        ...incoming,
        status: 'PENDING',
        snoozeUntil: null,
        lastSnoozedUntil: prev.lastSnoozedUntil || null,
        wasSnoozed: prev.wasSnoozed || false,
        actedAt: null,
        actedQuantity: null,
        financialImpact: null,
        note: null,
      };
    }

    // Preserve active snooze or current-cycle completed/dismissed state
    return {
      ...incoming,
      status: prev.status === 'RESOLVED_BY_ENGINE' ? 'PENDING' : prev.status,
      snoozeUntil: prev.snoozeUntil,
      lastSnoozedUntil: prev.lastSnoozedUntil,
      wasSnoozed: prev.wasSnoozed,
      actedAt: prev.actedAt,
      actedQuantity: prev.actedQuantity,
      financialImpact: prev.financialImpact,
      note: prev.note,
    };
  });

  db.decisions = sortByModuleBPriority(mergedDecisions);
  db.watchItems = incomingWatch;

  // Keep inventory register riskStatus synchronized with latest Module B output
  if (Array.isArray(snapshot.inventory)) {
    db.inventory = snapshot.inventory;
  } else {
    const decisionByProductBatch = new Map(
      db.decisions.map((d) => [`${d.productId}::${d.batchId}`, d]),
    );
    const watchByProductBatch = new Map(
      db.watchItems.map((w) => [`${w.productId}::${w.batchId}`, w]),
    );

    db.inventory = db.inventory.map((inv) => {
      const key = `${inv.productId}::${inv.batchId}`;
      const dec = decisionByProductBatch.get(key);
      if (dec) {
        return {
          ...inv,
          quantity: dec.quantity,
          riskStatus: dec.riskStatus,
          salesStatus: dec.salesStatus,
        };
      }
      const w = watchByProductBatch.get(key);
      if (w) {
        return {
          ...inv,
          quantity: w.quantity,
          riskStatus: 'Watch',
          salesStatus: w.salesStatus,
        };
      }
      return inv.stockStatus === 'Expired'
        ? inv
        : { ...inv, riskStatus: 'Safe' };
    });

    // Add any newly introduced products from snapshot that weren't in register
    const existingInvKeys = new Set(
      db.inventory.map((i) => `${i.productId}::${i.batchId}`),
    );
    for (const d of db.decisions) {
      const key = `${d.productId}::${d.batchId}`;
      if (!existingInvKeys.has(key)) {
        db.inventory.push({
          productId: d.productId,
          sku: d.sku,
          batchId: d.batchId,
          productName: d.productName,
          strength: d.strength,
          quantity: d.quantity,
          unit: d.unit,
          expiryDate: d.expiryDate,
          supplier: d.supplier,
          stockStatus: 'In Stock',
          riskStatus: d.riskStatus,
          salesStatus: d.salesStatus,
          unitValue: d.unitValue,
        });
      }
    }
  }

  // Re-run snooze expiration check in case any snoozed item expired on cycleDate
  syncCycleAndSnoozes(db, cycleDate);
}

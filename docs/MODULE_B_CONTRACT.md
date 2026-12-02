# Module A & Module B Integration in Module C

## Integrated Architecture

Module C connects directly to Member 1 (Module A: `src/modules/data`) and Member 2 (Module B: `src/modules/engine`) without duplicating any inventory storage rules or risk calculations:

1. **Module A (`src/modules/data`)**
   - Source of truth for suppliers, return policies, discount policies, products, batches, sales, and stock movements (`localStorage` key `pharmacyShelf.v1`).
   - Module C reads live data via `getBatchRecords()`, `getProducts()`, `getSuppliers()`, `getSalesSpeed()`, and `getBatches()`.
   - When Nusrat records a `RETURNED` decision in Module C, `useDecisionActions` deducts the stock in Module A via `returnToSupplier()` after backend confirmation.

2. **Module B (`src/modules/engine`)**
   - Source of truth for expiry risk classification (`ActToday`, `DiscountOnly`, `Watch`, `Safe`, `Lost`), `needsDecisionToday`, `dinBaki`, `returnDeadline`, `returnDinBaki`, `options`, `valueAtRisk`, `priorityScore`, `rank`, and `confidence`.
   - Module C calls `evaluateInventory(today)` via `src/modules/report/services/liveEngineSync.ts` and adapts results through `src/modules/report/services/moduleBAdapter.ts`.
   - `needsDecisionToday === true` items appear in **Today's Decisions**; `needsDecisionToday === false` flagged items appear in **Watch**.

3. **Module C Backend Persistence (`server/`)**
   - Stores daily cycles, decision states (`PENDING`, `RETURNED`, `DISCOUNTED`, `DISMISSED`, `SNOOZED`), snooze wake-up schedules, audit history, configurable daily Top N limit, and financial summary totals in `server/data/db.json`.
   - `server/fixtures/moduleBSeed.mjs` is isolated to backend cold-start/standalone API tests only and is automatically cleared once `MODULE_AB_LIVE` snapshots sync from the browser.

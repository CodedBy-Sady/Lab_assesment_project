# Module A — Data & Rule Management (`src/modules/data`)

Public read-only API for downstream modules (e.g. Member 2 Risk Engine and Member 3 Reports).
All functions are pure reads with no side effects.

## Imports

```ts
import {
  getBatchRecords,
  getProducts,
  getSuppliers,
  getSalesSpeed,
} from '../data';
```

## Contract

### `getBatchRecords(today?: string): Batch[]`

Returns one `Batch` record per stored batch with **`quantity > 0`**, sorted by `expiryDate` ascending.
Batches with `quantity === 0` remain persisted internally but are excluded from this output.

- **`today`**: Optional `'YYYY-MM-DD'` reference date (defaults to local calendar today). Used to compute `salesSpeed`.

Each returned `Batch` (`src/shared/types/types.ts`) has:

| Field | Type | Notes |
| --- | --- | --- |
| `productId` | `string` | Unique product ID |
| `productName` | `string` | Product display name |
| `strength` | `string \| null` | Optional strength (e.g. `'20mg'`, `'100ml'`) |
| `unit` | `string` | Stock unit (e.g. `'strips'`, `'boxes'`, `'bottles'`) |
| `batchId` | `string` | Unique batch ID |
| `quantity` | `number` | Positive integer (`> 0`) |
| `expiryDate` | `string` | `'YYYY-MM-DD'`. Expired iff `expiryDate < today` (`expiryDate === today` is NOT expired) |
| `supplierId` | `string` | Supplier ID |
| `supplier` | `string` | Supplier display name |
| `returnAccepted` | `boolean` | Whether supplier accepts near-expiry returns |
| `returnCutoffDays` | `number \| null` | Integer `0..730` when `returnAccepted === true`; `null` when `returnAccepted === false` |
| `discountAllowed` | `boolean` | Defaults to `false` for newly created products |
| `maxDiscountPercent` | `number \| null` | `> 0` and `<= 100` when `discountAllowed === true`; `null` otherwise |
| `costPrice` | `number \| null` | Optional unit cost (`>= 0`, max 2 decimals) for value-at-risk |
| `salesSpeed` | `number \| null` | Units/day rounded to 4 decimals, or `null` if the product has no sales history |

> **Important `salesSpeed` distinction:**
> - `null` = unknown (zero `SaleRecord` entries exist for this product).
> - `0` = product has historical sales, but zero units sold inside the active `salesWindowDays` window (`30`, `60`, or `90` days up to and including `today`).

### `getProducts(): Product[]`

Returns all stored products.

### `getSuppliers(): Supplier[]`

Returns all stored suppliers and their return rules.

### `getSalesSpeed(productId: string, today?: string): number | null`

Returns the product's sales speed (units/day, rounded to 4 decimals) using the configured `settings.salesWindowDays` (`30 | 60 | 90`).
Uses `effectiveDays = min(W, daysBetween(firstSaleDate, today) + 1)` so newly introduced items are not underestimated.

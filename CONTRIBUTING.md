# Contributing to Trestle

Thank you for helping improve Trestle!

## Local Setup

```bash
git clone <your-fork-url> trestle
cd trestle
npm install
npm run dev
```

Run checks before opening a PR:

```bash
npm run typecheck
npm run build
npm test
# Optional (requires Python 3 + pip install cryptography) with server running:
npm run test:interop
```

---

## Adding a New Mock FIP Bank

1. Add the FIP entry in `seedDatabase` inside [seed.ts](apps/server/src/db/seed.ts) (e.g., `{ id: 'PNB-FIP', name: 'Punjab National Bank', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 380 }`).
2. Add any matching IFSC codes to `ifscRows` in `seedDatabase`.
3. Verify `npm test` passes (note: `08-mock-data-fi-types-scenarios.test.ts` checks FIP count if you add new seeded FIPs—update the assertion if appropriate).

## Adding a New Indian Financial Persona

1. Build a deterministic transaction generator function in [mock-generator.ts](apps/server/src/db/mock-generator.ts) using the passed `mulberry32` PRNG (`rng`) and `dateAtMonthDay(anchor, monthsAgo, day)` so dates never exceed `anchor` and every `POST /api/v2/sim/reset` is 100% reproducible.
2. Add the customer & accounts inside `seedPersonasForWorkspace` in [seed.ts](apps/server/src/db/seed.ts) using the `id(...)` prefix helper so multi-project isolation (`proj_*`) never collides on primary keys or `linkRefNumber`.
3. Always use `finalizeBalancedTransactions(...)` and integer **paise** (`bigint`) so `openingBalancePaise + sum(credits) - sum(debits) === closingBalancePaise` holds strictly.

## Adding a New BBPS Biller

1. Add the biller object to the `billers` array in [seed.ts](apps/server/src/db/seed.ts) under one of `ELECTRICITY`, `BROADBAND`, `LOAN_REPAYMENT`, `FASTAG`, or `WATER`.
2. Update `bbpsBillers` count assertion in `apps/server/tests/04-kyc-esign-bbps.test.ts` if needed.

---

## Coding Standards & PR Checklist

- **Zero native C++ addons (`node-gyp`-free):** Never add packages like `better-sqlite3`, `bcrypt`, `sharp`, or `canvas`.
- **100% offline runtime:** Never add external CDN scripts, Google Fonts, or outbound HTTP dependencies in `apps/web`.
- **Integer monetary math:** Store and calculate all INR amounts as `bigint` paise; serialize via `paiseToInrString`.
- **Tests:** Every new feature or bugfix must include Vitest coverage in `apps/server/tests/`.

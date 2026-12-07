# CartGuard Pricing Test Suite

TypeScript pricing engine and Vitest component suite for the fictional **Nile Gadgets** cart.

- **Node:** 22.12+ (see `package.json` engines)
- **Stack:** TypeScript (strict), Vitest, no network / no real-clock dependency in tests

## Requirements & traceability (R1–R11)

| Requirement | Implementation (real source) | Test names (real) | How covered / why these cases |
|---|---|---|---|
| R1 line total + input validation | `src/order.ts` → `lineTotal`, `round2` | `lineTotal (R1) > returns $expected for price $price x quantity $quantity ...` (5 cases); `rejects invalid quantity $label ($quantity)...` (4 cases); `rejects invalid unit price $label ($unitPrice)...` (4 cases); `allows a zero price (R1 edge)` | Normal + rounding (12.345, 1.005) + zero price; invalid quantity/price cases assert `RangeError` and that message contains item/field/received value. |
| R2 subtotal | `src/order.ts` → `subtotal` | `subtotal (R2) > sums rounded line totals ...`; `returns zero for an empty cart`; `sums line totals rounded to cents (R2 rounding case)`; `validates each item instead of summing raw fields...` | Verifies per-line rounding-then-sum, empty cart, rounding case, and delegation to `lineTotal` validation. |
| R3 tier discount | `src/order.ts` → `tierDiscountPercent` | `tierDiscountPercent (R3) > returns $expected% at subtotal $subtotalAmount ($label)` (6 boundary cases incl. 499.99/500/999.99/1000); `uses only the 15% tier at 1000 (tiers do not add)` | Exact boundaries required by spec; explicit non-additive tiers check. |
| R4 coupon lookup/eligibility | `src/coupons.ts` → `findCoupon`, `applyCoupon` | `coupon rules (R4) > trims and normalizes $input...`; `defines SAVE10...`; `defines SAVE20...`; `defines FLAT50...`; `rejects unknown codes...`; `rejects SAVE20 below minimum and names SAVE20, 800, and the received subtotal`; `allows SAVE20 at exactly the 800 minimum...` | Trim/case normalization, each coupon definition, unknown-code error, SAVE20 minimum failure includes code/min/received; exact-minimum acceptance. |
| R5 discount order/cap/floor | `src/coupons.ts` → `applyCoupon`; `src/order.ts` → `calculateWithCoupon` | `discount order and cap (R5) > applies tier first, then coupon on the amount after tier ...`; `caps FLAT50 at the amount remaining after tier discount`; `never returns a negative discounted order amount (floor at 0)`; `rounds percentage coupon discount to cents`; `handles the brief worked example end-to-end (R5 example)` | Proves tier-before-coupon base, FLAT50 cap, floor at 0, cent rounding, and the brief's worked example. |
| R6 VAT | `src/order.ts` → `calculateWithCoupon`; `src/config.ts` | `VAT (R6) > uses the default VAT rate of 14%...`; `rounds VAT to two decimals (0.14 * 10.00 = 1.40)`; `rounds VAT half-up at the cent boundary (10.05 * 0.14 = 1.407 -> 1.41)`; `does not tax shipping...` | Default 14%, rounding (including a real half-up case), and VAT base excludes shipping. |
| R7 shipping | `src/order.ts` → `shippingFee`, `calculateWithCoupon` | `shippingFee (R7) > is free for an empty cart...`; `free at exactly the threshold`; `free above the threshold`; `costs 50 below the threshold`; `uses 500 as the default free-shipping threshold...`; `uses the amount after discounts...`; `uses the configured threshold from readPricingConfig (R7/R9)` | Empty-cart rule, threshold boundaries, default threshold, discounted-amount base, and configured threshold. |
| R8 full breakdown | `src/order.ts` → `calculateOrder` | `calculateOrder (R8) > returns all-zero breakdown for an empty cart...`; `matches the subtotal-exactly-500 boundary case (total 563, shipping 50)`; `matches the brief worked example (no coupon, default config) total 959.31` (hand-derived in test comment); `combines tier + percent coupon + VAT + shipping...`; `applies FLAT50 as an EGP amount...`; `keeps discount amounts as EGP amounts...` | Full object equality on key cases (empty, boundary 500, worked example) plus combined-order checks. |
| R9 runtime config | `src/config.ts` → `readPricingConfig` | `readPricingConfig (R9) > uses defaults...`; `treats empty/whitespace values as absent...`; `reads env vars on every call (no stale cached config)`; rejects invalid VAT_RATE values (3 cases) naming field+value; `rejects VAT_RATE above 1... names field, received value, and expected range`; rejects invalid FREE_SHIPPING_THRESHOLD (2 cases) | Defaults, empty-as-missing, no caching, invalid-value errors include field/value (and range for VAT>1). |
| R10 async catalog pricing | `src/coupons.ts` → `fetchCoupon`; `src/order.ts` → `priceOrder` | `async pricing (R10) > waits ~50ms before returning a known coupon (fake timers)`; `rejects unknown coupon code after the delay...`; `priceOrder returns the same breakdown as calculateOrder...`; `priceOrder works without a coupon...`; `rejects SAVE20 below minimum after the async coupon lookup...` | Fake timers (no real 50ms wait), unknown-code rejection, sync/async parity, no-coupon path, async SAVE20 min enforcement. |
| R11 no mutation | all modules (pure functions) | `no side effects (R11) > does not mutate the items array or item objects during calculateOrder`; `does not mutate the coupon object passed to applyCoupon`; `does not mutate items during async priceOrder`; `returns a coupon copy so callers cannot mutate the internal coupon table (R11)` | Inputs are `Object.freeze`d; assertions compare JSON before/after; coupon table protection verified by mutating returned copy. |

## Install & run

```bash
npm install
npm test
npm run typecheck
```

- `npm test` runs Vitest once (`vitest run`).
- `npm run typecheck` runs `tsc --noEmit` (strict).
- No network access and no real sleeps required (async tests use fake timers).

## Fault seeding evidence (before/after)

See [`fault-log.md`](./fault-log.md) for the full per-fault record.

- **Before (baseline):** 74/74 tests passing.
- **Faults seeded:** 12 (one at a time, reverted after each run) covering wrong math, wrong boundary, missing validation/normalization, async delay/missing-await behavior, and stale config/default caching.
- **Result:** 12/12 killed. **Mutation score (manual, seeded): 100% (12/12).**
- Each entry records: requirement broken, seeded fault, predicted test, actual evidence, action taken.

## Project structure

```
src/
  types.ts      # shared types (CartItem, Coupon, config, OrderBreakdown)
  config.ts     # readPricingConfig (env read per call)
  coupons.ts    # coupon table, find/apply/fetchCoupon
  order.ts      # pricing math + calculateOrder/priceOrder
  pricing.ts    # public entrypoint re-exports
tests/
  builders.ts   # aCartItem(overrides) test builder
  pricing.test.ts
scripts/
  seed-faults.mjs
```

## Pull requests

The GitHub repository history/PRs are the source of truth (this ZIP may contain only the HEAD snapshot). Expected PR sequence:

1. `feature/pricing-engine` → typed pricing engine split into modules.
2. `test/core-suite` → deterministic Vitest suite + builder.
3. `test/fault-seeding` → fault log / seeding evidence.
4. `docs/readme-and-ai-verification` → README, traceability, AI disclosure.

PR links (merged):
1. https://github.com/EngAhmedMohamedA/cartguard-pricing-test-suite-/pull/1 (eature/pricing-engine)
2. https://github.com/EngAhmedMohamedA/cartguard-pricing-test-suite-/pull/2 (	est/core-suite)
3. https://github.com/EngAhmedMohamedA/cartguard-pricing-test-suite-/pull/3 (	est/fault-seeding)
4. https://github.com/EngAhmedMohamedA/cartguard-pricing-test-suite-/pull/4 (docs/readme-and-ai-verification)

## Limitations / assumptions

- Money is EGP with 2-decimal rounding (`round2` uses half-up via `Math.round` with epsilon).
- Coupon codes are the three fixed codes in the brief; unknown codes throw with the code included.
- `readPricingConfig()` reads `process.env` on every call (no cache) so tests and runtime see updates.
- The brief worked-example numbers are documented with a hand derivation in tests; the suite asserts the hand-derived values produced by the specified rules.

## Self-review notes

- Confirmed no `any`, no `@ts-ignore`, strict TS enabled.
- Confirmed no real timers/network in tests (fake timers for async coupon delay).
- Confirmed inputs are not mutated (frozen-object assertions) and `findCoupon` returns a copy.
- Confirmed env vars restored in `afterEach`.

## AI-use statement (specific)

- **Tool used:** Claude (chat) for implementation/test drafting assistance.
- **What AI helped with (specific):** drafting the initial module split (`types/config/coupons/order`), generating the first pass of Vitest cases for R1–R11, and drafting the fault-log table structure.
- **What I verified / corrected myself:** ran `npm test` and `npm run typecheck`; checked every expected value by hand (notably the R5 worked example and the subtotal=500 / total=563 boundary case); confirmed error messages include required fields (item/field/received; coupon code/min/received; config field/value/range); confirmed fake timers are used (no real 50ms waits) and env is restored in `afterEach`.
- **AI mistake caught/corrected:** an AI-drafted rounding test used `0.1 + 0.2` style values that did not actually exercise a non-trivial cent rounding; I replaced it with the `10.05 * 0.14 = 1.407 -> 1.41` case and added hand-derivation comments. I also made the R10 test attach the rejection assertion before advancing timers so a missing rejection would fail the test.
- **Faults seeded against risky/AI-touched areas:** F01/F03 (rounding/validation delegation), F08 (discount base order), F09 (VAT base), F11 (missing delay/await-like timing), F12 (stale config cache) — all killed (see `fault-log.md`).


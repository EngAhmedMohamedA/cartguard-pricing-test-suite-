# Fault seeding log

Each fault below was introduced **alone** in `src/pricing.ts` (or the noted module), followed by a full Vitest run, and then the baseline source was restored before the next fault. The suite was green before and after each run.

**Baseline (before seeding):** 1 test file, 74 tests passed (after strengthening).  
**After seeding run (per fault):** the mutated source was reverted immediately; baseline re-run passed.

| ID | Requirement broken | Seeded fault (what changed) | Predicted test that should catch it | Actual result / evidence | Action taken |
|---|---|---|---|---|---|
| F01 | R1 | Return an unrounded line total (`unitPrice * quantity` instead of `round2(...)`). | `lineTotal > returns $expected for price $price x quantity $quantity` (12.345 and 1.005 cases). | **Killed (exit 1).** `Tests 2 failed | 72 passed (74)`. FAIL: `lineTotal (R1) > returns 12.35 for price 12.345 x quantity 1 ...` and the 1.005 case. | Kept rounding in `lineTotal`; no production change needed (fault was injected then reverted). |
| F02 | R1 | Allow quantity zero (`quantity < 0` instead of `< 1`). | `lineTotal > rejects invalid quantity zero (0)...` and `subtotal > validates each item...`. | **Killed (exit 1).** `Tests 2 failed | 72 passed (74)`. FAIL: quantity-zero rejection case; FAIL: subtotal validation case. | Kept `quantity < 1` guard. |
| F03 | R2 | Sum raw `unitPrice * quantity` in `subtotal` instead of validated rounded `lineTotal(item)`. | `subtotal > validates each item instead of summing raw fields (delegates to lineTotal)`. | **Killed (exit 1).** `Tests 1 failed | 73 passed (74)`. FAIL: `subtotal (R2) > validates each item instead of summing raw fields...`. | Kept `sum + lineTotal(item)` so validation/rounding stay centralized. |
| F04 | R3 / R5 / R8 | Move the 1000 EGP tier boundary above 1000 (`> 1000` instead of `>= 1000`). | `tierDiscountPercent > returns 15% at subtotal 1000 (exactly 1000 boundary)` and the R5/R8 1000-subtotal cases. | **Killed (exit 1).** `Tests 5 failed | 69 passed (74)`. FAIL: R3 boundary at 1000, R3 "uses only the 15% tier at 1000", R5 tier-first case, R8 combined-order case, R8 EGP-amount case. | Kept `>= 1000` boundary. |
| F05 | R3 | Move the 500 EGP tier boundary above 500 (`> 500` instead of `>= 500`). | `tierDiscountPercent > returns 10% at subtotal 500 (exactly 500 boundary)`. | **Killed (exit 1).** `Tests 1 failed | 73 passed (74)`. FAIL: R3 boundary at 500. | Kept `>= 500` boundary. |
| F06 | R4 | Stop trimming coupon input (removed `trim()`). | `coupon rules > trims and normalizes  SAVE20  to SAVE20` / ` flat50 `. | **Killed (exit 1).** `Tests 2 failed | 72 passed (74)`. FAIL: the two whitespace-normalization cases. | Kept `code.trim().toUpperCase()`. |
| F07 | R4 | Lower the SAVE20 minimum subtotal to 700. | `coupon rules > rejects SAVE20 below minimum...` and `async pricing > rejects SAVE20 below minimum...`. | **Killed (exit 1).** `Tests 3 failed | 71 passed (74)`. FAIL: SAVE20 definition, SAVE20-below-minimum sync case, SAVE20-below-minimum async case. | Kept minimum `800` in coupon definition and guard. |
| F08 | R5 | Apply the percentage coupon to the pre-tier subtotal (used `orderSubtotal` instead of `amountAfterTier`). | `discount order and cap > applies tier first, then coupon on the amount after tier` and the R8 combined-order case. | **Killed (exit 1).** `Tests 2 failed | 72 passed (74)`. FAIL: R5 tier-first case; FAIL: R8 combined order. | Kept coupon base as `amountAfterTier`. |
| F09 | R6 | Tax shipping as part of VAT (`(discountedAmount + shipping) * vatRate`). | `VAT > does not tax shipping...` and R8 full-breakdown cases. | **Killed (exit 1).** `Tests 5 failed | 69 passed (74)`. FAIL: default VAT case, VAT rounding case, "does not tax shipping", R8 simple order, R8 FLAT50 breakdown. | Kept VAT base as `discountedAmount` only. |
| F10 | R7 | Use the VAT-inclusive amount for the free-shipping test (`discountedAmount + vat >= threshold`). | `shippingFee > uses the amount after discounts (not the pre-discount subtotal)`. | **Killed (exit 1).** `Tests 1 failed | 73 passed (74)`. FAIL: R7 "uses the amount after discounts" case. | Kept shipping decision on `discountedAmount` (before VAT/shipping). |
| F11 | R10 (missing await / async behavior) | Resolve coupon lookup immediately without the 50ms catalog delay (removed `await new Promise(setTimeout, 50)`). | `async pricing > waits ~50ms before returning a known coupon (fake timers)`. | **Killed (exit 1).** `Tests 1 failed | 73 passed (74)`. FAIL: R10 delay test (settled before timer advanced). | Restored the 50ms delay; kept fake-timer test that asserts not-settled at 49ms. |
| F12 | R9 (config default / stale config) | Cache `readPricingConfig()` result in a module-level variable (read once, never refreshed). | `readPricingConfig > reads env vars on every call (no stale cached config)`. | **Killed (exit 1).** `Tests 1 failed | 73 passed (74)`. FAIL: R9 "reads env vars on every call" (second read returned stale value). | Kept config read per call (no module cache); test confirms a changed env var is observed. |

## Summary

- Faults seeded: **12** (one at a time, reverted after each run).
- Killed: **12**. Survived: **0**.
- Categories covered: wrong math/rounding (F01,F03,F08,F09), wrong boundary (F04,F05,F07,F10), missing validation/normalization (F02,F06), async timing/missing-await equivalent (F11), stale config / config-default caching (F12).
- Mutation score (seeded faults): **100% (12/12 killed)**. This is a manual fault-seeding score, not an automated mutation-testing tool score.

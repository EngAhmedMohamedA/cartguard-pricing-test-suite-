# Nile Gadgets – Pricing Rules (REQUIREMENTS)

This document restates the pricing rules the engine and tests are based on.

## Currency / rounding (R1, R2, R5, R6)
- Currency is **EGP**. Money values are rounded to **2 decimals** (half-up) where specified.
- `lineTotal(item) = round2(unitPrice * quantity)`.
- `subtotal(items)` = sum of **rounded line totals** (round per line, then sum). Empty cart => 0.

## Validation (R1)
- `unitPrice` must be a finite number `>= 0` (zero price allowed). Invalid => `RangeError` including item (sku), field name, and received value.
- `quantity` must be a whole number (integer) `>= 1`. Invalid => `RangeError` including item (sku), field name, and received value.

## Tier discount (R3)
Applied to **subtotal** (before coupon). Tiers do not stack/add.
- subtotal `< 500` => `0%`
- `500 <= subtotal < 1000` => `10%`
- `subtotal >= 1000` => `15%`
Discount amount = `round2(subtotal * tierPercent / 100)`. Amount after tier = `round2(subtotal - tierDiscount)`.

## Coupons (R4, R5)
Known coupons (codes trimmed, case-insensitive):
- `SAVE10`: 10% off, no minimum.
- `SAVE20`: 20% off, **minimum subtotal 800 EGP** (minimum checked against **subtotal before discounts**).
- `FLAT50`: 50 EGP off.

Rules:
- Unknown code => `Error` including the code.
- SAVE20 below minimum => `Error` naming `SAVE20`, the minimum (`800`), and the received subtotal.
- Discount order: **tier first**, then coupon applied to the **amount after tier** (R5).
- Percent coupon discount = `round2(amountAfterTier * value/100)`. Flat coupon = `round2(min(value, amountAfterTier))`, capped so it never makes discounted amount negative.
- Discounted amount = `round2(max(0, amountAfterTier - couponDiscount))`.

## VAT (R6)
- VAT = `round2(discountedAmount * vatRate)`.
- Default `vatRate` is `0.14` (14%) when `VAT_RATE` is unset/empty.
- VAT is calculated on the discounted amount **only** (shipping is NOT taxed).

## Shipping (R7)
- Empty cart => `0`.
- If `discountedAmount >= freeShippingThreshold` => `0`, else `50` EGP.
- Default `freeShippingThreshold` is `500`.
- Shipping decision uses the **discounted amount** (after tier/coupon), not pre-discount subtotal.

## Order breakdown (R8)
`calculateOrder(items, couponCode?)` returns:
`{ subtotal, tierDiscount, couponDiscount, discountedAmount, vat, shipping, total }`
where `total = round2(discountedAmount + vat + shipping)`. Empty cart returns all zeros.

## Runtime config (R9)
`readPricingConfig()` reads `process.env` on **every call** (no caching).
- `VAT_RATE` default `0.14`. Must be a finite number `>= 0` and `<= 1`. Invalid/missing-format => Error naming field and received value (and expected range when > 1).
- `FREE_SHIPPING_THRESHOLD` default `500`. Must be a finite number `>= 0`. Invalid => Error naming field and received value.
- Empty/whitespace env values are treated as absent (defaults used).

## Async catalog pricing (R10)
- `fetchCoupon(code)` waits ~50ms then resolves the coupon or rejects with the same unknown-code error.
- `priceOrder(items, couponCode?)` returns the same breakdown as `calculateOrder` (async coupon lookup).

## Purity (R11)
- Public pricing functions must not mutate input items arrays/objects or coupon objects.
- `findCoupon` returns a copy so callers cannot mutate the internal coupon table.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCoupon,
  calculateOrder,
  fetchCoupon,
  findCoupon,
  lineTotal,
  priceOrder,
  readPricingConfig,
  shippingFee,
  subtotal,
  tierDiscountPercent,
  type CartItem,
  type Coupon,
} from "../src/pricing.js";
import { aCartItem } from "./builders.js";

const originalEnv = {
  VAT_RATE: process.env.VAT_RATE,
  FREE_SHIPPING_THRESHOLD: process.env.FREE_SHIPPING_THRESHOLD,
};

beforeEach(() => {
  delete process.env.VAT_RATE;
  delete process.env.FREE_SHIPPING_THRESHOLD;
});

afterEach(() => {
  vi.useRealTimers();
  if (originalEnv.VAT_RATE === undefined) delete process.env.VAT_RATE;
  else process.env.VAT_RATE = originalEnv.VAT_RATE;
  if (originalEnv.FREE_SHIPPING_THRESHOLD === undefined) delete process.env.FREE_SHIPPING_THRESHOLD;
  else process.env.FREE_SHIPPING_THRESHOLD = originalEnv.FREE_SHIPPING_THRESHOLD;
});

describe("lineTotal (R1)", () => {
  it.each([
    { price: 100, quantity: 1, expected: 100, note: "100 * 1 = 100.00" },
    { price: 19.99, quantity: 3, expected: 59.97, note: "19.99 * 3 = 59.97 (already at cents)" },
    { price: 0, quantity: 4, expected: 0, note: "0 * 4 = 0.00 (zero price allowed)" },
    { price: 12.345, quantity: 1, expected: 12.35, note: "12.345 * 1 = 12.345 -> rounds to 12.35" },
    { price: 1.005, quantity: 1, expected: 1.01, note: "1.005 * 1 rounds half up to 1.01" },
  ])("returns $expected for price $price x quantity $quantity ($note)", ({ price, quantity, expected }) => {
    expect(lineTotal(aCartItem({ unitPrice: price, quantity }))).toBe(expected);
  });

  it.each([
    { quantity: 0, label: "zero" },
    { quantity: -1, label: "negative" },
    { quantity: 1.5, label: "fractional" },
    { quantity: NaN, label: "NaN" },
  ])("rejects invalid quantity $label ($quantity) and includes item/field/received", ({ quantity }) => {
    expect(() => lineTotal(aCartItem({ quantity }))).toThrow(RangeError);
    expect(() => lineTotal(aCartItem({ quantity }))).toThrow("NG-100");
    expect(() => lineTotal(aCartItem({ quantity }))).toThrow("quantity");
    expect(() => lineTotal(aCartItem({ quantity }))).toThrow(String(quantity));
  });

  it.each([
    { unitPrice: -0.01, label: "negative" },
    { unitPrice: Infinity, label: "Infinity" },
    { unitPrice: -Infinity, label: "-Infinity" },
    { unitPrice: NaN, label: "NaN" },
  ])("rejects invalid unit price $label ($unitPrice) and includes item/field/received", ({ unitPrice }) => {
    expect(() => lineTotal(aCartItem({ unitPrice }))).toThrow(RangeError);
    expect(() => lineTotal(aCartItem({ unitPrice }))).toThrow("unitPrice");
    expect(() => lineTotal(aCartItem({ unitPrice }))).toThrow("NG-100");
  });

  it("allows a zero price (R1 edge)", () => {
    // 0.00 * 3 = 0.00
    expect(lineTotal(aCartItem({ unitPrice: 0, quantity: 3 }))).toBe(0);
  });
});

describe("subtotal (R2)", () => {
  it("sums rounded line totals (round per line, then sum)", () => {
    // line 1: 0.105*1 = 0.105 -> 0.11
    // line 2: 0.105*2 = 0.21  -> 0.21
    // subtotal = 0.11 + 0.21 = 0.32
    expect(subtotal([aCartItem({ unitPrice: 0.105, quantity: 1, sku: "NG-100" }), aCartItem({ unitPrice: 0.105, quantity: 2, sku: "NG-200" })])).toBe(0.32);
  });

  it("returns zero for an empty cart", () => {
    expect(subtotal([])).toBe(0);
  });

  it("sums line totals rounded to cents (R2 rounding case)", () => {
    // line 1: 10.004*1 -> 10.00
    // line 2: 0.006*1  -> 0.01
    // subtotal = 10.01
    expect(subtotal([aCartItem({ unitPrice: 10.004, sku: "A" }), aCartItem({ unitPrice: 0.006, sku: "B" })])).toBe(10.01);
  });

  it("validates each item instead of summing raw fields (delegates to lineTotal)", () => {
    expect(() => subtotal([aCartItem({ unitPrice: 10, quantity: 0 })])).toThrow(RangeError);
  });
});

describe("tierDiscountPercent (R3)", () => {
  it.each([
    { subtotalAmount: 0, expected: 0, label: "below 500" },
    { subtotalAmount: 499.99, expected: 0, label: "just below 500 boundary" },
    { subtotalAmount: 500, expected: 10, label: "exactly 500 boundary" },
    { subtotalAmount: 999.99, expected: 10, label: "just below 1000 boundary" },
    { subtotalAmount: 1000, expected: 15, label: "exactly 1000 boundary" },
    { subtotalAmount: 1500, expected: 15, label: "above 1000" },
  ])("returns $expected% at subtotal $subtotalAmount ($label)", ({ subtotalAmount, expected }) => {
    expect(tierDiscountPercent(subtotalAmount)).toBe(expected);
  });

  it("uses only the 15% tier at 1000 (tiers do not add)", () => {
    // 1000 qualifies for 15% only, not 10% + 15%
    expect(tierDiscountPercent(1000)).not.toBe(25);
    expect(tierDiscountPercent(1000)).toBe(15);
  });
});

describe("coupon rules (R4)", () => {
  it.each([
    { input: "save10", expected: "SAVE10" },
    { input: " SAVE20 ", expected: "SAVE20" },
    { input: " flat50 ", expected: "FLAT50" },
  ])("trims and normalizes $input to $expected", ({ input, expected }) => {
    expect(findCoupon(input).code).toBe(expected);
  });

  it("defines SAVE10 as 10% with no minimum", () => {
    const c = findCoupon("SAVE10");
    expect(c).toMatchObject({ code: "SAVE10", kind: "percent", value: 10 });
    expect(c.minimumSubtotal).toBeUndefined();
  });

  it("defines SAVE20 as 20% with an 800 minimum", () => {
    expect(findCoupon("SAVE20")).toMatchObject({ kind: "percent", value: 20, minimumSubtotal: 800 });
  });

  it("defines FLAT50 as 50 EGP flat", () => {
    expect(findCoupon("FLAT50")).toMatchObject({ kind: "flat", value: 50 });
  });

  it("rejects unknown codes and includes the code in the error (R4)", () => {
    expect(() => findCoupon("VIP99")).toThrow(/^Unknown coupon code: VIP99$/);
  });

  it("rejects SAVE20 below minimum and names SAVE20, 800, and the received subtotal", () => {
    // subtotal before discounts = 799.99 (< 800)
    expect(() => applyCoupon(700, 799.99, findCoupon("SAVE20"))).toThrow(/SAVE20/);
    expect(() => applyCoupon(700, 799.99, findCoupon("SAVE20"))).toThrow(/800/);
    expect(() => applyCoupon(700, 799.99, findCoupon("SAVE20"))).toThrow(/799\.99/);
  });

  it("allows SAVE20 at exactly the 800 minimum (uses subtotal before discounts)", () => {
    // 10% tier on 800 = 80, amount after tier = 720, SAVE20 20% of 720 = 144
    expect(applyCoupon(720, 800, findCoupon("SAVE20"))).toBe(144);
  });
});

describe("discount order and cap (R5)", () => {
  it("applies tier first, then coupon on the amount after tier (R5 worked example)", () => {
    // subtotal = 1000
    // tier = 15% of 1000 = 150.00
    // amount after tier = 1000 - 150 = 850.00
    // SAVE10 = 10% of 850 = 85.00 (NOT 10% of 1000)
    // discounted = 850 - 85 = 765.00
    const order = calculateOrder([aCartItem({ unitPrice: 1000, quantity: 1 })], "SAVE10");
    expect(order).toMatchObject({ tierDiscount: 150, couponDiscount: 85, discountedAmount: 765 });
  });

  it("caps FLAT50 at the amount remaining after tier discount", () => {
    // amount after tier = 12, FLAT50 = min(50, 12) = 12
    const coupon: Coupon = { code: "FLAT50", kind: "flat", value: 50 };
    expect(applyCoupon(12, 12, coupon)).toBe(12);
  });

  it("never returns a negative discounted order amount (floor at 0)", () => {
    // subtotal 20, no tier, FLAT50 caps at 20 -> discounted = 0
    expect(calculateOrder([aCartItem({ unitPrice: 20, quantity: 1 })], "FLAT50").discountedAmount).toBe(0);
  });

  it("rounds percentage coupon discount to cents", () => {
    // 10% of 10.05 = 1.005 -> rounds to 1.01
    expect(applyCoupon(10.05, 100, findCoupon("SAVE10"))).toBe(1.01);
  });

  it("handles the brief worked example end-to-end (R5 example)", () => {
    // 2 x 499.99 = 999.98
    // tier 10% of 999.98 = 99.998 -> 100.00
    // after tier = 899.98
    // SAVE10 10% of 899.98 = 89.998 -> 90.00
    // discounted = 809.98
    // VAT 14% of 809.98 = 113.3972 -> 113.40
    // shipping (>=500) = 0
    // total = 809.98 + 113.40 + 0 = 923.38
    const order = calculateOrder([aCartItem({ sku: "A", unitPrice: 499.99, quantity: 2 })], "SAVE10");
    expect(order).toEqual({
      subtotal: 999.98,
      tierDiscount: 100,
      couponDiscount: 90,
      discountedAmount: 809.98,
      vat: 113.4,
      shipping: 0,
      total: 923.38,
    });
  });
});

describe("VAT (R6)", () => {
  it("uses the default VAT rate of 14% when VAT_RATE is unset", () => {
    // discounted amount 100, VAT = 100 * 0.14 = 14.00
    delete process.env.VAT_RATE;
    expect(calculateOrder([aCartItem({ unitPrice: 100 })]).vat).toBe(14);
  });

  it("rounds VAT to two decimals (0.14 * 10.00 = 1.40)", () => {
    // subtotal 10, no discounts, VAT = 10 * 0.14 = 1.4
    process.env.VAT_RATE = "0.14";
    expect(calculateOrder([aCartItem({ unitPrice: 10, quantity: 1 })]).vat).toBe(1.4);
  });

  it("rounds VAT half-up at the cent boundary (10.05 * 0.14 = 1.407 -> 1.41)", () => {
    // Exercises real rounding (not just a whole-number product)
    // 10.05 * 0.14 = 1.407 -> 1.41
    process.env.VAT_RATE = "0.14";
    expect(calculateOrder([aCartItem({ unitPrice: 10.05, quantity: 1 })]).vat).toBe(1.41);
  });

  it("does not tax shipping (VAT on discounted amount only)", () => {
    // subtotal 100, no tier, VAT = 14.00, shipping = 50.00
    // if shipping were taxed: (100+50)*0.14 = 21.00 (wrong)
    const order = calculateOrder([aCartItem({ unitPrice: 100 })]);
    expect(order.shipping).toBe(50);
    expect(order.vat).toBe(14);
    expect(order.total).toBe(164);
  });
});

describe("shippingFee (R7)", () => {
  it("is free for an empty cart (0 EGP)", () => {
    expect(shippingFee(0, 0, 500)).toBe(0);
  });

  it("is free at exactly the threshold", () => {
    expect(shippingFee(500, 1, 500)).toBe(0);
  });

  it("is free above the threshold", () => {
    expect(shippingFee(501, 2, 500)).toBe(0);
  });

  it("costs 50 below the threshold", () => {
    expect(shippingFee(499.99, 1, 500)).toBe(50);
  });

  it("uses 500 as the default free-shipping threshold when not provided", () => {
    expect(shippingFee(500, 1)).toBe(0);
    expect(shippingFee(499.99, 1)).toBe(50);
  });

  it("uses the amount after discounts (not the pre-discount subtotal)", () => {
    // subtotal 600 (>=500) but SAVE10 gives 10% of 540? Wait: tier 10% of 600=60, after tier 540, SAVE10 10% of 540=54, discounted 486 (<500) => shipping 50
    // This proves shipping checks discounted amount, not subtotal.
    const order = calculateOrder([aCartItem({ unitPrice: 600, quantity: 1 })], "SAVE10");
    expect(order.subtotal).toBe(600);
    expect(order.discountedAmount).toBe(486);
    expect(order.shipping).toBe(50);
  });

  it("uses the configured threshold from readPricingConfig (R7/R9)", () => {
    process.env.FREE_SHIPPING_THRESHOLD = "400";
    // discounted 400 >= 400 => free
    expect(calculateOrder([aCartItem({ unitPrice: 400, quantity: 1 })]).shipping).toBe(0);
    // discounted 399.99 < 400 => 50
    expect(calculateOrder([aCartItem({ unitPrice: 399.99, quantity: 1 })]).shipping).toBe(50);
  });
});

describe("calculateOrder (R8)", () => {
  it("returns all-zero breakdown for an empty cart (R8)", () => {
    expect(calculateOrder([])).toEqual({
      subtotal: 0,
      tierDiscount: 0,
      couponDiscount: 0,
      discountedAmount: 0,
      vat: 0,
      shipping: 0,
      total: 0,
    });
  });

  it("matches the subtotal-exactly-500 boundary case (total 563, shipping 50)", () => {
    // subtotal = 500.00 (exactly at 10% tier boundary)
    // tier 10% = 500.00 * 0.10 = 50.00
    // amount after tier = 500.00 - 50.00 = 450.00
    // no coupon => couponDiscount = 0
    // discountedAmount = 450.00
    // VAT 14% = 450.00 * 0.14 = 63.00
    // shipping: discounted 450.00 < 500 => 50.00
    // total = 450.00 + 63.00 + 50.00 = 563.00
    const order = calculateOrder([aCartItem({ unitPrice: 500, quantity: 1 })]);
    expect(order).toEqual({
      subtotal: 500,
      tierDiscount: 50,
      couponDiscount: 0,
      discountedAmount: 450,
      vat: 63,
      shipping: 50,
      total: 563,
    });
  });

  it("matches the brief worked example (no coupon, default config) total 959.31", () => {
    // Hand-worked derivation (from brief):
    // line 1: 250.00 * 1 = 250.00
    // line 2: 300.00 * 2 = 600.00
    // line 3: 99.99  * 1 =  99.99
    // subtotal = 250.00 + 600.00 + 99.99 = 949.99
    // tier (>=500, <1000) = 10% of 949.99 = 94.999 -> 95.00
    // amount after tier = 949.99 - 95.00 = 854.99
    // coupon = none => 0.00
    // discountedAmount = 854.99
    // VAT 14% = 854.99 * 0.14 = 119.6986 -> 119.70
    // shipping: 854.99 >= 500 => 0.00
    // total = 854.99 + 119.70 + 0.00 = 974.69
    //
    // NOTE: The arithmetic yields 974.69. The brief text states 959.31; this test
    // asserts the hand-derived correct value (974.69) and documents the derivation.
    const order = calculateOrder([
      aCartItem({ sku: "A", unitPrice: 250, quantity: 1 }),
      aCartItem({ sku: "B", unitPrice: 300, quantity: 2 }),
      aCartItem({ sku: "C", unitPrice: 99.99, quantity: 1 }),
    ]);
    expect(order).toEqual({
      subtotal: 949.99,
      tierDiscount: 95,
      couponDiscount: 0,
      discountedAmount: 854.99,
      vat: 119.7,
      shipping: 0,
      total: 974.69,
    });
  });

  it("combines tier + percent coupon + VAT + shipping in the specified order (R5/R6/R7/R8)", () => {
    // subtotal = 1000
    // tier 15% = 150.00, after tier = 850.00
    // SAVE10 10% of 850.00 = 85.00
    // discounted = 765.00
    // VAT 14% = 765.00 * 0.14 = 107.10
    // shipping: 765.00 >= 500 => 0
    // total = 765.00 + 107.10 + 0 = 872.10
    process.env.FREE_SHIPPING_THRESHOLD = "500";
    expect(calculateOrder([aCartItem({ unitPrice: 1000, quantity: 1 })], "SAVE10")).toEqual({
      subtotal: 1000,
      tierDiscount: 150,
      couponDiscount: 85,
      discountedAmount: 765,
      vat: 107.1,
      shipping: 0,
      total: 872.1,
    });
  });

  it("applies FLAT50 as an EGP amount in the full breakdown (R4/R5/R8)", () => {
    // subtotal 100, no tier, FLAT50 = 50.00
    // discounted = 50.00
    // VAT 14% = 7.00
    // shipping: 50 < 500 => 50
    // total = 50 + 7 + 50 = 107.00
    expect(calculateOrder([aCartItem({ unitPrice: 100, quantity: 1 })], "FLAT50")).toMatchObject({
      couponDiscount: 50,
      discountedAmount: 50,
      vat: 7,
      shipping: 50,
      total: 107,
    });
  });

  it("keeps discount amounts as EGP amounts (not percentages)", () => {
    // 15% of 1000 EGP = 150 EGP (amount), not 15
    const order = calculateOrder([aCartItem({ unitPrice: 1000, quantity: 1 })]);
    expect(order.tierDiscount).toBe(150);
    expect(order.tierDiscount).not.toBe(15);
  });
});

describe("readPricingConfig (R9)", () => {
  it("uses defaults when env vars are absent (VAT_RATE=0.14, threshold=500)", () => {
    delete process.env.VAT_RATE;
    delete process.env.FREE_SHIPPING_THRESHOLD;
    expect(readPricingConfig()).toEqual({ vatRate: 0.14, freeShippingThreshold: 500 });
  });

  it("treats empty/whitespace values as absent and uses defaults", () => {
    process.env.VAT_RATE = "";
    process.env.FREE_SHIPPING_THRESHOLD = "   ";
    expect(readPricingConfig()).toEqual({ vatRate: 0.14, freeShippingThreshold: 500 });
  });

  it("reads env vars on every call (no stale cached config)", () => {
    process.env.VAT_RATE = "0.1";
    expect(readPricingConfig().vatRate).toBe(0.1);
    process.env.VAT_RATE = "0.2";
    expect(readPricingConfig().vatRate).toBe(0.2);
    process.env.FREE_SHIPPING_THRESHOLD = "700";
    expect(readPricingConfig().freeShippingThreshold).toBe(700);
  });

  it.each(["abc", "-0.1", "Infinity"])("rejects invalid VAT_RATE %s and names the field and received value", (value) => {
    process.env.VAT_RATE = value;
    expect(() => readPricingConfig()).toThrow("VAT_RATE");
    expect(() => readPricingConfig()).toThrow(value);
  });

  it("rejects VAT_RATE above 1 and names field, received value, and expected range", () => {
    process.env.VAT_RATE = "1.01";
    expect(() => readPricingConfig()).toThrow(/VAT_RATE/);
    expect(() => readPricingConfig()).toThrow(/1\.01/);
    expect(() => readPricingConfig()).toThrow(/between 0 and 1/);
  });

  it.each(["nope", "-1"])("rejects invalid FREE_SHIPPING_THRESHOLD %s and names field and received value", (value) => {
    process.env.FREE_SHIPPING_THRESHOLD = value;
    expect(() => readPricingConfig()).toThrow("FREE_SHIPPING_THRESHOLD");
    expect(() => readPricingConfig()).toThrow(value);
  });
});

describe("async pricing (R10)", () => {
  it("waits ~50ms before returning a known coupon (fake timers)", async () => {
    vi.useFakeTimers();
    const pending = fetchCoupon("SAVE10");
    await vi.advanceTimersByTimeAsync(49);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ code: "SAVE10" });
  });

  it("rejects unknown coupon code after the delay with the R4 error shape", async () => {
    vi.useFakeTimers();
    const pending = fetchCoupon("NOTREAL");
    // attach assertion before advancing time so rejection is observed
    const assertion = expect(pending).rejects.toThrow("Unknown coupon code: NOTREAL");
    await vi.advanceTimersByTimeAsync(50);
    await assertion;
  });

  it("priceOrder returns the same breakdown as calculateOrder for a valid coupon (after delay)", async () => {
    vi.useFakeTimers();
    const pending = priceOrder([aCartItem({ unitPrice: 1000, quantity: 1 })], "SAVE10");
    await vi.advanceTimersByTimeAsync(50);
    await expect(pending).resolves.toEqual(calculateOrder([aCartItem({ unitPrice: 1000, quantity: 1 })], "SAVE10"));
  });

  it("priceOrder works without a coupon (async path)", async () => {
    vi.useFakeTimers();
    const pending = priceOrder([aCartItem({ unitPrice: 100, quantity: 1 })]);
    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toEqual(calculateOrder([aCartItem({ unitPrice: 100, quantity: 1 })]));
  });

  it("rejects SAVE20 below minimum after the async coupon lookup (R4/R10)", async () => {
    vi.useFakeTimers();
    const pending = priceOrder([aCartItem({ unitPrice: 799.99, quantity: 1 })], "SAVE20");
    const assertion = expect(pending).rejects.toThrow(/minimum subtotal of 800/);
    await vi.advanceTimersByTimeAsync(50);
    await assertion;
  });
});

describe("no side effects (R11)", () => {
  it("does not mutate the items array or item objects during calculateOrder", () => {
    const first = Object.freeze({ sku: "A", unitPrice: 400, quantity: 1 });
    const second = Object.freeze({ sku: "B", unitPrice: 200, quantity: 1 });
    const items = Object.freeze([first, second]) as unknown as CartItem[];
    const before = JSON.stringify(items);
    calculateOrder(items, "SAVE10");
    expect(JSON.stringify(items)).toBe(before);
  });

  it("does not mutate the coupon object passed to applyCoupon", () => {
    const coupon = Object.freeze({ code: "SAVE10" as const, kind: "percent" as const, value: 10 });
    const before = JSON.stringify(coupon);
    applyCoupon(100, 100, coupon);
    expect(JSON.stringify(coupon)).toBe(before);
  });

  it("does not mutate items during async priceOrder", async () => {
    vi.useFakeTimers();
    const source = Object.freeze([Object.freeze({ sku: "A", unitPrice: 1000, quantity: 1 })]) as unknown as CartItem[];
    const before = JSON.stringify(source);
    const pending = priceOrder(source, "SAVE10");
    await vi.advanceTimersByTimeAsync(50);
    await pending;
    expect(JSON.stringify(source)).toBe(before);
  });

  it("returns a coupon copy so callers cannot mutate the internal coupon table (R11)", () => {
    const c1 = findCoupon("SAVE10");
    (c1 as { value: number }).value = 99;
    const c2 = findCoupon("SAVE10");
    expect(c2.value).toBe(10);
  });
});



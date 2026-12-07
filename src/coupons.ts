import type { Coupon, CouponCode } from "./types.js";
import { round2 } from "./pricing.js";

const COUPONS: Readonly<Record<CouponCode, Readonly<Coupon>>> = Object.freeze({
  SAVE10: Object.freeze({ code: "SAVE10", kind: "percent", value: 10 }),
  SAVE20: Object.freeze({ code: "SAVE20", kind: "percent", value: 20, minimumSubtotal: 800 }),
  FLAT50: Object.freeze({ code: "FLAT50", kind: "flat", value: 50 }),
});

export function findCoupon(code: string): Coupon {
  const normalized = code.trim().toUpperCase();
  if (normalized === "SAVE10" || normalized === "SAVE20" || normalized === "FLAT50") {
    return { ...COUPONS[normalized] };
  }
  throw new Error(`Unknown coupon code: ${code}`);
}

export function applyCoupon(
  amountAfterTier: number,
  subtotalBeforeDiscounts: number,
  coupon: Coupon,
): number {
  if (coupon.code === "SAVE20" && subtotalBeforeDiscounts < (coupon.minimumSubtotal ?? 800)) {
    throw new Error(
      `Coupon ${coupon.code} requires a minimum subtotal of ${coupon.minimumSubtotal ?? 800}; received ${subtotalBeforeDiscounts}`,
    );
  }

  if (coupon.kind === "percent") return round2(amountAfterTier * (coupon.value / 100));
  return round2(Math.min(coupon.value, Math.max(0, amountAfterTier)));
}

export async function fetchCoupon(code: string): Promise<Coupon> {
  await new Promise<void>((resolve) => setTimeout(resolve, 50));
  return findCoupon(code);
}

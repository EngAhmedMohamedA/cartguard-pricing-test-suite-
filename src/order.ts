import type { CartItem, Coupon, OrderBreakdown } from "./types.js";
import { readPricingConfig } from "./config.js";
import { applyCoupon, fetchCoupon, findCoupon } from "./coupons.js";

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function received(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

export function lineTotal(item: CartItem): number {
  const sku = item?.sku;
  const unitPrice: unknown = item?.unitPrice;
  const quantity: unknown = item?.quantity;

  if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new RangeError(
      `Invalid item ${String(sku)}: unitPrice must be a finite number >= 0; received ${received(unitPrice)}`,
    );
  }
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) {
    throw new RangeError(
      `Invalid item ${String(sku)}: quantity must be a whole number >= 1; received ${received(quantity)}`,
    );
  }

  return round2(unitPrice * quantity);
}

export function subtotal(items: readonly CartItem[]): number {
  return round2(items.reduce((sum, item) => sum + lineTotal(item), 0));
}

export function tierDiscountPercent(subtotalAmount: number): number {
  if (subtotalAmount >= 1000) return 15;
  if (subtotalAmount >= 500) return 10;
  return 0;
}

export function shippingFee(
  discountedAmount: number,
  itemCount: number,
  freeShippingThreshold = 500,
): number {
  if (itemCount === 0 || discountedAmount >= freeShippingThreshold) return 0;
  return 50;
}

function zeroBreakdown(): OrderBreakdown {
  return {
    subtotal: 0,
    tierDiscount: 0,
    couponDiscount: 0,
    discountedAmount: 0,
    vat: 0,
    shipping: 0,
    total: 0,
  };
}

function calculateWithCoupon(items: readonly CartItem[], coupon?: Coupon): OrderBreakdown {
  const config = readPricingConfig();
  if (items.length === 0) return zeroBreakdown();

  const orderSubtotal = subtotal(items);
  const tierPercent = tierDiscountPercent(orderSubtotal);
  const tierDiscount = round2(orderSubtotal * (tierPercent / 100));
  const amountAfterTier = round2(orderSubtotal - tierDiscount);
  const couponDiscount = coupon ? applyCoupon(amountAfterTier, orderSubtotal, coupon) : 0;
  const discountedAmount = round2(Math.max(0, amountAfterTier - couponDiscount));
  const vat = round2(discountedAmount * config.vatRate);
  const shipping = shippingFee(discountedAmount, items.length, config.freeShippingThreshold);

  return {
    subtotal: orderSubtotal,
    tierDiscount,
    couponDiscount,
    discountedAmount,
    vat,
    shipping,
    total: round2(discountedAmount + vat + shipping),
  };
}

export function calculateOrder(items: readonly CartItem[], couponCode?: string): OrderBreakdown {
  const coupon = couponCode === undefined ? undefined : findCoupon(couponCode);
  return calculateWithCoupon(items, coupon);
}

export async function priceOrder(items: readonly CartItem[], couponCode?: string): Promise<OrderBreakdown> {
  const coupon = couponCode === undefined ? undefined : await fetchCoupon(couponCode);
  return calculateWithCoupon(items, coupon);
}

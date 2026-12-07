export interface CartItem {
  sku: string;
  unitPrice: number;
  quantity: number;
}

export type CouponCode = "SAVE10" | "SAVE20" | "FLAT50";

export interface Coupon {
  code: CouponCode;
  kind: "percent" | "flat";
  value: number;
  minimumSubtotal?: number;
}

export interface PricingConfig {
  vatRate: number;
  freeShippingThreshold: number;
}

export interface OrderBreakdown {
  subtotal: number;
  tierDiscount: number;
  couponDiscount: number;
  discountedAmount: number;
  vat: number;
  shipping: number;
  total: number;
}

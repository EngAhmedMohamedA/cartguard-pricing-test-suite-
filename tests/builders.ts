import type { CartItem } from "../src/pricing.js";

export function aCartItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    sku: "NG-100",
    unitPrice: 100,
    quantity: 1,
    ...overrides,
  };
}

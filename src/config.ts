import type { PricingConfig } from "./types.js";

function received(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

function parseConfigValue(name: "VAT_RATE" | "FREE_SHIPPING_THRESHOLD", fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Invalid ${name}: received ${received(raw)}; expected a non-negative number`);
  }
  return parsed;
}

export function readPricingConfig(): PricingConfig {
  const vatRate = parseConfigValue("VAT_RATE", 0.14);
  if (vatRate > 1) {
    throw new Error(
      `Invalid VAT_RATE: received ${received(process.env.VAT_RATE)}; expected a number between 0 and 1 (e.g. 0.14 for 14%)`,
    );
  }

  const freeShippingThreshold = parseConfigValue("FREE_SHIPPING_THRESHOLD", 500);
  return { vatRate, freeShippingThreshold };
}

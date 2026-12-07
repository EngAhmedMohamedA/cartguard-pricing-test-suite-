import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const faults = [
  { id: "F01", req: "R1", file: "src/order.ts", description: "Return an unrounded line total", before: "return round2(unitPrice * quantity);", after: "return unitPrice * quantity;" },
  { id: "F02", req: "R1", file: "src/order.ts", description: "Allow quantity zero", before: "quantity < 1", after: "quantity < 0" },
  { id: "F03", req: "R2", file: "src/order.ts", description: "Sum raw unit price times quantity instead of validated rounded lines", before: "sum + lineTotal(item)", after: "sum + item.unitPrice * item.quantity" },
  { id: "F04", req: "R3", file: "src/order.ts", description: "Move the 1,000 EGP tier boundary above 1,000", before: "subtotalAmount >= 1000", after: "subtotalAmount > 1000" },
  { id: "F05", req: "R3", file: "src/order.ts", description: "Move the 500 EGP tier boundary above 500", before: "subtotalAmount >= 500", after: "subtotalAmount > 500" },
  { id: "F06", req: "R4", file: "src/coupons.ts", description: "Stop trimming coupon input", before: "code.trim().toUpperCase()", after: "code.toUpperCase()" },
  { id: "F07", req: "R4", file: "src/coupons.ts", description: "Lower the SAVE20 minimum subtotal to 700", before: "minimumSubtotal: 800", after: "minimumSubtotal: 700" },
  { id: "F08", req: "R5", file: "src/coupons.ts", description: "Apply the percentage coupon to the pre-tier subtotal", before: "applyCoupon(amountAfterTier, orderSubtotal, coupon)", after: "applyCoupon(orderSubtotal, orderSubtotal, coupon)" },
  { id: "F09", req: "R6", file: "src/order.ts", description: "Tax shipping as part of VAT", before: "const vat = round2(discountedAmount * config.vatRate);", after: "const vat = round2((discountedAmount + shippingFee(discountedAmount, items.length, config.freeShippingThreshold)) * config.vatRate);" },
  { id: "F10", req: "R7", file: "src/order.ts", description: "Use the VAT-inclusive amount for the free-shipping test", before: "shippingFee(discountedAmount, items.length, config.freeShippingThreshold)", after: "shippingFee(discountedAmount + vat, items.length, config.freeShippingThreshold)" },
  { id: "F11", req: "R10", file: "src/coupons.ts", description: "Resolve coupon lookup immediately without the catalog delay", before: "await new Promise<void>((resolve) => setTimeout(resolve, 50));", after: "await Promise.resolve();" },
  { id: "F12", req: "R9", file: "src/config.ts", description: "Cache config so env changes are ignored (stale config)", before: "export function readPricingConfig(): PricingConfig {", after: "let __cached: PricingConfig | undefined;\nexport function readPricingConfig(): PricingConfig {\n  if (__cached) return __cached;" },
];

function applyExactlyOnce(source, before, after, id) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`${id}: expected exactly one source match for ${JSON.stringify(before)}`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

const results = [];
for (const fault of faults) {
  const sourcePath = path.join(root, fault.file);
  const baseline = readFileSync(sourcePath, "utf8");
  try {
    const mutant = applyExactlyOnce(baseline, fault.before, fault.after, fault.id);
    writeFileSync(sourcePath, mutant);
    const run = spawnSync(npm, ["test", "--", "--reporter=dot"], {
      cwd: root,
      encoding: "utf8",
      shell: process.platform === "win32",
      timeout: 120_000,
    });
    const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    const failures = output
      .split(/\r?\n/)
      .filter((line) => /^\s*FAIL\s+tests\/|^\s*Test Files\s+\d+|^\s*Tests\s+\d+\s+failed/.test(line))
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(-8);
    const killed = run.status !== 0;
    results.push({ ...fault, killed, failures, exitCode: run.status });
    if (!killed) {
      process.stdout.write(`${fault.id}: SURVIVED - ${fault.description}\n`);
    } else {
      process.stdout.write(`${fault.id}: KILLED (exit ${run.status}) - ${fault.description}\n`);
    }
  } finally {
    writeFileSync(sourcePath, baseline);
  }
}

const killedCount = results.filter((r) => r.killed).length;
const lines = [
  "# Fault seeding log",
  "",
  "Each fault below was introduced **alone** in the noted source file, followed by a full Vitest run, and then the baseline source was restored before the next fault.",
  "",
  `**Mutation score (manual, seeded faults): ${killedCount}/${results.length} killed (${Math.round((killedCount / results.length) * 100)}%).**`,
  "",
  "| ID | Req | Seeded fault | Predicted test | Result | Evidence |",
  "|---|---|---|---|---|---|",
];
for (const r of results) {
  lines.push(`| ${r.id} | ${r.req} | ${r.description} | (see fault-log.md in repo for prediction) | ${r.killed ? "Killed" : "Survived"} (exit ${r.exitCode}) | ${r.failures.join("; ").replaceAll("|", "\\|") || "n/a"} |`);
}
lines.push("", `Total: ${results.length} faults seeded; ${killedCount} killed.`, "");
writeFileSync(path.join(root, "fault-log.md"), lines.join("\n"));

if (killedCount !== results.length) process.exit(1);

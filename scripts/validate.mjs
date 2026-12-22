import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isValidAddress,
  computeCowNetBuyAmount,
  buildCowAppData,
  formatUnits,
  estimateMonthlyRevenue
} from "../app.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const required = ["package.json", "LICENSE", "README.md", "config.example.json", "index.html", "styles.css", "app.js"];

for (const f of required) {
  assert.ok(fs.existsSync(path.join(root, f)), `Missing required file: ${f}`);
}

const cfg = JSON.parse(fs.readFileSync(path.join(root, "config.example.json"), "utf8"));
assert.ok(isValidAddress(cfg.payout.affiliateFeeRecipient), "Invalid recipient address");
assert.equal(cfg.deBridgeDln.maxAffiliateFeeBps, 1000, "deBridge max BPS should be 1000");
assert.equal(cfg.cowProtocol.maxVolumeBps, 100, "CoW max volumeBps should be 100");
assert.equal(cfg.cowProtocol.partnerFeeSchemaVersion, "1.0.0", "CoW schema should be 1.0.0");

// Test CoW BigInt deduction math (50 bps = 0.5%)
const res = computeCowNetBuyAmount("68213339070867226", 50);
assert.equal(res.partnerFeeBuyToken, "341066695354336");
assert.equal(res.netBuyAmountToSign, "67872272375512890");
assert.equal(BigInt(res.partnerFeeBuyToken) + BigInt(res.netBuyAmountToSign), BigInt(res.quotedBuyAmount));

// Test CoW cap clamping (>100 bps clamps to 100)
const clamped = buildCowAppData(500, cfg.payout.affiliateFeeRecipient);
assert.equal(clamped.metadata.partnerFee.volumeBps, 100);

// Test formatting & revenue math
assert.equal(formatUnits("500723", 6, 6), "0.500723");
const rev = estimateMonthlyRevenue(250000, 50);
assert.equal(rev.monthly, 1250);
assert.equal(rev.annual, 15000);

// Compliance scan: no gmail, linkedin, ¥99, 砖块儿, or private keys
const banned = [/@gmail\.com/i, /linkedin\.com/i, /¥99/, /砖块儿/, /0x[a-fA-F0-9]{64}/];
for (const f of required) {
  const txt = fs.readFileSync(path.join(root, f), "utf8");
  for (const rx of banned) {
    // Allow 0x appDataHash in app.js only
    if (rx.source === "0x[a-fA-F0-9]{64}" && f === "app.js") continue;
    assert.ok(!rx.test(txt), `Compliance violation (${rx}) in ${f}`);
  }
}

console.log("PASS: debridge-cow-affiliate-widget (7 files, config schema, BigInt fee math, BPS caps, compliance scan)");

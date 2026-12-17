import test from "node:test";
import assert from "node:assert/strict";
import { calculateMarketPrice, calculateMarketResale, marketDiscountLabel } from "../src/market_logic.js";

test("market quotes are stable within a four-hour window and change in the next window", () => {
 const t = Date.UTC(2026, 11, 17, 8);
 assert.equal(calculateMarketPrice(10_000n, 3, t, 30, 0), calculateMarketPrice(10_000n, 3, t + 60_000, 30, 0));
 assert.notEqual(calculateMarketPrice(10_000n, 3, t, 30, 0), calculateMarketPrice(10_000n, 3, t + 4 * 60 * 60 * 1000, 30, 0));
});

test("scarcity increases the quote and seller standing reduces it", () => {
 const t = Date.UTC(2026, 11, 17, 8);
 const normal = calculateMarketPrice(10_000n, 4, t, 30, 0);
 const scarce = calculateMarketPrice(10_000n, 4, t, 3, 0);
 const trusted = calculateMarketPrice(10_000n, 4, t, 30, 30);
 assert.ok(scarce > normal);
 assert.ok(trusted < normal);
});

test("market prices remain positive and resale pays 55 percent", () => {
 assert.ok(calculateMarketPrice(1n, 1, 0, 0, 0) >= 1n);
 assert.equal(calculateMarketResale(10_000n), 5_500n);
 assert.equal(calculateMarketResale(1n), 1n);
});

test("standing discounts have explicit thresholds", () => {
 assert.equal(marketDiscountLabel(0), "aucune");
 assert.equal(marketDiscountLabel(5), "2 %");
 assert.equal(marketDiscountLabel(15), "4 %");
 assert.equal(marketDiscountLabel(30), "8 %");
});

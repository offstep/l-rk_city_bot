import test from "node:test";
import assert from "node:assert/strict";
import { formatInteger, uiHeader, uiMeter, uiNotice } from "../src/format.js";

test("formats bigint balances without losing precision", () => {
  assert.equal(formatInteger("900719925474099312345"), "900 719 925 474 099 312 345");
});

test("formats zero and negative integers", () => {
  assert.equal(formatInteger("0"), "0");
  assert.equal(formatInteger("-1200"), "-1 200");
});

test("renders bounded progress meters", () => {
  assert.equal(uiMeter(50, 100, 10), "▰▰▰▰▰▱▱▱▱▱");
  assert.equal(uiMeter(-5, 100, 5), "▱▱▱▱▱");
  assert.equal(uiMeter(150, 100, 5), "▰▰▰▰▰");
  assert.equal(uiMeter(10, 0, 4), "▱▱▱▱");
});

test("renders consistent Telegram headers and notices", () => {
  assert.match(uiHeader("🏙️", "Centre de contrôle"), /CENTRE DE CONTRÔLE/);
  assert.match(uiNotice("success", "Opération validée", "Crédit effectué"), /✓  OPÉRATION VALIDÉE/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { formatInteger } from "../src/format.js";

test("formats bigint balances without losing precision", () => {
  assert.equal(formatInteger("900719925474099312345"), "900 719 925 474 099 312 345");
});

test("formats zero and negative integers", () => {
  assert.equal(formatInteger("0"), "0");
  assert.equal(formatInteger("-1200"), "-1 200");
});

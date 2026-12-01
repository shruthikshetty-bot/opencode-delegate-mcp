import test from "node:test";
import assert from "node:assert/strict";
import { parsePositiveInt } from "../src/config.js";

test("parsePositiveInt returns fallback for empty values", () => {
  assert.equal(parsePositiveInt(undefined, 10, "X"), 10);
  assert.equal(parsePositiveInt(null, 10, "X"), 10);
  assert.equal(parsePositiveInt("", 10, "X"), 10);
});

test("parsePositiveInt accepts valid integers", () => {
  assert.equal(parsePositiveInt("5", 10, "X"), 5);
  assert.equal(parsePositiveInt(1000, 10, "X"), 1000);
});

test("parsePositiveInt rejects invalid values", () => {
  for (const value of ["abc", -1, 0, Infinity, NaN, 1.5]) {
    assert.throws(() => parsePositiveInt(value, 10, "X"), /positive integer/);
  }
});

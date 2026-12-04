import { test } from "node:test";
import assert from "node:assert";
import { normalizeMobile } from "./mobileFormat.js";

test("a clean international number is accepted", () => {
  assert.strictEqual(normalizeMobile("+971501234567"), "+971501234567");
});

test("spaces, dashes and brackets are removed", () => {
  assert.strictEqual(normalizeMobile("+971 50 123 4567"), "+971501234567");
  assert.strictEqual(normalizeMobile("+971-50-123-4567"), "+971501234567");
  assert.strictEqual(normalizeMobile("+92 (300) 123 4567"), "+923001234567");
});

test("a leading 00 counts as the plus sign", () => {
  assert.strictEqual(normalizeMobile("00971501234567"), "+971501234567");
});

test("local numbers without a country code are rejected", () => {
  assert.strictEqual(normalizeMobile("0501234567"), null);
  assert.strictEqual(normalizeMobile("501234567"), null);
});

test("wrong length, letters and empty input are rejected", () => {
  assert.strictEqual(normalizeMobile("+1234567"), null);
  assert.strictEqual(normalizeMobile("+1234567890123456"), null);
  assert.strictEqual(normalizeMobile("+971 50 abc 4567"), null);
  assert.strictEqual(normalizeMobile(""), null);
  assert.strictEqual(normalizeMobile(undefined), null);
});

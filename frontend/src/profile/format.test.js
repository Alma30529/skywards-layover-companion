import { test } from "node:test";
import assert from "node:assert";
import { formatDate, formatPoints, formatSigned } from "./format.js";

test("points get thousands separators", () => {
  assert.strictEqual(formatPoints(0), "0");
  assert.strictEqual(formatPoints(950), "950");
  assert.strictEqual(formatPoints(1250), "1,250");
  assert.strictEqual(formatPoints(15200), "15,200");
});

test("bad points values show as 0", () => {
  assert.strictEqual(formatPoints(undefined), "0");
  assert.strictEqual(formatPoints("abc"), "0");
});

test("earned points show a plus sign", () => {
  assert.strictEqual(formatSigned(120), "+120");
  assert.strictEqual(formatSigned(1500), "+1,500");
  assert.strictEqual(formatSigned(0), "+0");
  assert.strictEqual(formatSigned(-40), "-40");
});

test("dates are written day month year with no zero padding", () => {
  assert.strictEqual(formatDate("2026-12-01"), "1 Dec 2026");
  assert.strictEqual(formatDate("2026-11-20"), "20 Nov 2026");
  assert.strictEqual(formatDate("2026-01-09"), "9 Jan 2026");
});

test("a missing or malformed date shows nothing", () => {
  assert.strictEqual(formatDate(""), "");
  assert.strictEqual(formatDate(undefined), "");
  assert.strictEqual(formatDate("tomorrow"), "");
});

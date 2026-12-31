import assert from "node:assert/strict";
import { test } from "node:test";
import { orderTotalCents } from "../src/index.ts";

test("sums quantity times unit price", () => {
  const items = [
    { quantity: 2, unitPriceCents: 1999 },
    { quantity: 3, unitPriceCents: 10 },
  ];
  assert.equal(orderTotalCents(items), 4028);
});

test("an empty order totals zero", () => {
  assert.equal(orderTotalCents([]), 0);
});

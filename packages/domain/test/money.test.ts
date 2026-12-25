import test from "node:test";
import assert from "node:assert/strict";
import {
  allocationTotal,
  formatMinor,
  parseDecimalToMinor,
  splitEqual,
  splitExact,
  splitPercentage,
  splitWeighted,
} from "../src/index.js";

test("minor-unit parsing and formatting are exact", () => {
  assert.equal(parseDecimalToMinor("12.30"), 1230n);
  assert.equal(formatMinor(1230n), "12.30");
  assert.throws(() => parseDecimalToMinor("1.001"));
});

test("supported split strategies reconcile exactly", () => {
  assert.equal(allocationTotal(splitEqual(100n, ["A", "B", "C"])), 100n);
  assert.equal(
    allocationTotal(
      splitExact(100n, [
        { member: "A", amountMinor: 25n },
        { member: "B", amountMinor: 75n },
      ])
    ),
    100n
  );
  assert.equal(
    allocationTotal(
      splitPercentage(101n, [
        { member: "A", percentage: 50 },
        { member: "B", percentage: 50 },
      ])
    ),
    101n
  );
  assert.equal(
    allocationTotal(
      splitWeighted(101n, [
        { member: "A", weight: 1 },
        { member: "B", weight: 2 },
      ])
    ),
    101n
  );
});

test("seeded allocation scenarios conserve every minor unit", () => {
  let seed = 7919;
  for (let scenario = 0; scenario < 1000; scenario++) {
    seed = (seed * 48271) % 2147483647;
    const total = BigInt(seed % 1_000_000);
    const count = 2 + (seed % 8);
    const members = Array.from({ length: count }, (_, index) => `M${index}`);
    assert.equal(allocationTotal(splitEqual(total, members)), total, `scenario ${scenario}`);
    assert.equal(
      allocationTotal(
        splitWeighted(
          total,
          members.map((member, index) => ({ member, weight: index + 1 }))
        )
      ),
      total,
      `weighted ${scenario}`
    );
  }
});

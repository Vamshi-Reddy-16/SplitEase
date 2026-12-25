export type MinorUnits = bigint;
export type Allocation = { member: string; amountMinor: MinorUnits };

const MAX_SAFE_MINOR = 9007199254740991n;

export function parseDecimalToMinor(value: string, minorDigits = 2): MinorUnits {
  const normalized = value.trim();
  if (!/^\d+(\.\d+)?$/.test(normalized)) throw new Error("Invalid monetary amount.");
  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > minorDigits) throw new Error("Too many decimal places.");
  const minor =
    BigInt(whole!) * 10n ** BigInt(minorDigits) +
    BigInt((fraction + "0".repeat(minorDigits)).slice(0, minorDigits) || "0");
  if (minor < 0n || minor > MAX_SAFE_MINOR) throw new Error("Monetary amount is outside the supported range.");
  return minor;
}

export function formatMinor(minor: MinorUnits, minorDigits = 2): string {
  if (minor < 0n) throw new Error("Negative formatting requires an explicit sign.");
  const base = 10n ** BigInt(minorDigits);
  const whole = minor / base;
  const fraction = (minor % base).toString().padStart(minorDigits, "0");
  return `${whole}.${fraction}`;
}

function assertMembers(members: string[]) {
  if (!members.length || new Set(members).size !== members.length)
    throw new Error("Participants must be distinct and non-empty.");
}

function largestRemainder(totalMinor: MinorUnits, weights: bigint[]): bigint[] {
  if (
    totalMinor < 0n ||
    !weights.length ||
    weights.some((weight) => weight < 0n) ||
    weights.every((weight) => weight === 0n)
  )
    throw new Error("Invalid allocation weights.");
  const denominator = weights.reduce((sum, weight) => sum + weight, 0n);
  const raw = weights.map((weight) => ({
    base: (totalMinor * weight) / denominator,
    remainder: (totalMinor * weight) % denominator,
  }));
  let remainder = totalMinor - raw.reduce((sum, item) => sum + item.base, 0n);
  const order = raw
    .map((item, index) => ({ index, remainder: item.remainder }))
    .sort((a, b) => (b.remainder === a.remainder ? a.index - b.index : b.remainder > a.remainder ? 1 : -1));
  const result = raw.map((item) => item.base);
  for (let index = 0; index < order.length && remainder > 0n; index++, remainder--) result[order[index]!.index]!++;
  return result;
}

export function splitEqual(totalMinor: MinorUnits, members: string[]): Allocation[] {
  assertMembers(members);
  return largestRemainder(
    totalMinor,
    members.map(() => 1n)
  ).map((amountMinor, index) => ({ member: members[index]!, amountMinor }));
}

export function splitExact(totalMinor: MinorUnits, allocations: Allocation[]): Allocation[] {
  if (totalMinor < 0n || !allocations.length || allocations.some((allocation) => allocation.amountMinor < 0n))
    throw new Error("Invalid exact allocation.");
  if (allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0n) !== totalMinor)
    throw new Error("Exact allocations must reconcile to the total.");
  assertMembers(allocations.map((allocation) => allocation.member));
  return allocations.map((allocation) => ({ ...allocation }));
}

export function splitPercentage(
  totalMinor: MinorUnits,
  entries: { member: string; percentage: number }[]
): Allocation[] {
  assertMembers(entries.map((entry) => entry.member));
  if (
    entries.some((entry) => !Number.isFinite(entry.percentage) || entry.percentage < 0) ||
    Math.abs(entries.reduce((sum, entry) => sum + entry.percentage, 0) - 100) > 0.000001
  )
    throw new Error("Percentages must be non-negative and total 100.");
  const scale = 1_000_000n;
  const weights = entries.map((entry) => BigInt(Math.round(entry.percentage * Number(scale))));
  return largestRemainder(totalMinor, weights).map((amountMinor, index) => ({
    member: entries[index]!.member,
    amountMinor,
  }));
}

export function splitWeighted(totalMinor: MinorUnits, entries: { member: string; weight: number }[]): Allocation[] {
  assertMembers(entries.map((entry) => entry.member));
  if (entries.some((entry) => !Number.isInteger(entry.weight) || entry.weight <= 0))
    throw new Error("Weights must be positive integers.");
  return largestRemainder(
    totalMinor,
    entries.map((entry) => BigInt(entry.weight))
  ).map((amountMinor, index) => ({ member: entries[index]!.member, amountMinor }));
}

export function allocationTotal(allocations: Allocation[]): MinorUnits {
  return allocations.reduce((sum, allocation) => sum + allocation.amountMinor, 0n);
}
